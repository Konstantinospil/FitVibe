import type React from "react";
import { Suspense, lazy, useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import {
  HydrationBoundary,
  QueryClientProvider,
  type DehydratedState,
  type QueryClient,
} from "@tanstack/react-query";
import { queryClient as defaultQueryClient } from "../lib/queryClient";
import i18n, {
  ensurePageStringsLoaded,
  ensurePrivateTranslationsLoaded,
  loadLanguageTranslations,
} from "../i18n/config";
import type { PageStrings } from "../i18n/pageStrings";
import { getUserPreferences } from "../services/api";
import { returnPath } from "../lib/auth/returnPath";
import { takePrefetched } from "../utils/authenticatedPrefetch";
import { readDehydratedStateFromDocument } from "../ssr/dehydratedState";
import { useAfterLargestPaint } from "../hooks/useAfterLargestPaint";
// The guard (~1 KB) and layout (~2 KB) are on every authenticated route.
// Importing them eagerly removes two sequential chunk round trips from the
// critical path and means nothing above the guard can suspend, so a pending
// page chunk can never discard a settled guard (issue 634).
import ProtectedRoute from "../components/ProtectedRoute";
import MainLayout from "../layouts/MainLayout";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { LoadingFallback } from "../components/LoadingFallback";
import {
  loadAdminPasswordUpdate,
  loadBadges,
  loadCalendar,
  loadCookie,
  loadCorrectWorkout,
  loadDashboard,
  loadHome,
  loadInsights,
  loadJournal,
  loadLibrary,
  loadPointsHistory,
  loadPrivacy,
  loadSettings,
  loadSessionDetail,
  loadSharedWorkout,
  loadSocial,
  loadLog,
  loadLiveWorkout,
  loadStartWorkout,
  loadTerms,
  loadTermsReacceptance,
} from "./protectedPageLoaders";

/**
 * A page that renders strings of its own (`i18n/pageStrings`): it shows once both
 * have arrived. Pages render after the account language is set, so the strings come
 * in that language.
 */
const withPageStrings =
  <T,>(load: () => Promise<T>, ...pages: PageStrings[]) =>
  async (): Promise<T> => {
    const [module] = await Promise.all([load(), ...pages.map(ensurePageStringsLoaded)]);
    return module;
  };

const Home = lazy(loadHome);
const Calendar = lazy(loadCalendar);
const Journal = lazy(withPageStrings(loadJournal, "trackingConsent"));
const SessionDetail = lazy(withPageStrings(loadSessionDetail, "social"));
const CorrectWorkout = lazy(withPageStrings(loadCorrectWorkout, "correctWorkout"));
const Log = lazy(loadLog);
const StartWorkout = lazy(withPageStrings(loadStartWorkout, "liveWorkout"));
const LiveWorkout = lazy(withPageStrings(loadLiveWorkout, "liveWorkout"));
const Insights = lazy(withPageStrings(loadInsights, "insightsSurface"));
const Library = lazy(withPageStrings(loadLibrary, "exerciseLibrary"));
const Dashboard = lazy(withPageStrings(loadDashboard, "badges"));
const Badges = lazy(withPageStrings(loadBadges, "badges"));
const PointsHistory = lazy(withPageStrings(loadPointsHistory, "pointsHistory"));
const Social = lazy(withPageStrings(loadSocial, "social"));
const SharedWorkout = lazy(withPageStrings(loadSharedWorkout, "social"));
const Settings = lazy(withPageStrings(loadSettings, "settings", "trackingConsent"));
const Terms = lazy(withPageStrings(loadTerms, "legalConsent"));
const Privacy = lazy(withPageStrings(loadPrivacy, "legalConsent"));
const Cookie = lazy(loadCookie);
const TermsReacceptance = lazy(loadTermsReacceptance);
const AdminPasswordUpdate = lazy(loadAdminPasswordUpdate);

const fallback = <LoadingFallback />;

// Page chunks usually arrive before the guard settles (bootstrap.ts prefetches
// the current route), so this rarely shows. When it does, it fills only the
// content area inside MainLayout instead of replacing the whole screen.
const pageFallback = <LoadingFallback fill="content" />;

// Each page gets its own error boundary inside MainLayout, so a page that fails
// to render leaves the header and navigation usable instead of replacing the
// whole screen with the router-level boundary.
const page = (element: React.ReactElement) => (
  <ErrorBoundary>
    <Suspense fallback={pageFallback}>{element}</Suspense>
  </ErrorBoundary>
);

/**
 * Signing in swaps the public routes for these while the address is still
 * `/login`, so going on to the requested page is decided here.
 */
const AfterSignIn: React.FC = () => <Navigate to={returnPath(useLocation().state)} replace />;

type ProtectedRoutesProps = {
  queryClient?: QueryClient;
  dehydratedState?: DehydratedState;
};

function getDehydratedState(): DehydratedState | undefined {
  if (typeof document === "undefined") {
    return undefined;
  }
  return readDehydratedStateFromDocument(document);
}

const ProtectedRoutes: React.FC<ProtectedRoutesProps> = ({
  queryClient = defaultQueryClient,
  dehydratedState: propDehydratedState,
}) => {
  const [translationsReady, setTranslationsReady] = useState(false);

  useEffect(() => {
    let active = true;

    void (async () => {
      try {
        // Both operations are independent. Start them together, but keep
        // protected content gated until the authoritative language is ready.
        const [translations, preferencesResult] = await Promise.allSettled([
          ensurePrivateTranslationsLoaded(),
          takePrefetched("preferences", getUserPreferences),
        ]);
        if (translations.status === "rejected") {
          throw translations.reason;
        }
        if (preferencesResult.status === "rejected") {
          throw preferencesResult.reason;
        }
        const preferences = preferencesResult.value;
        // The account preference is authoritative after authentication (ADR-031).
        // The browser language remains a fallback if preferences cannot be fetched.
        if (!active) {
          return;
        }
        await loadLanguageTranslations(preferences.language);
        if (!active) {
          return;
        }
        await i18n.changeLanguage(preferences.language);
      } catch {
        // A preference read failure must not prevent access to protected routes.
      } finally {
        if (active) {
          setTranslationsReady(true);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  // Authenticated pages re-render their content in the signed-in layout, and
  // that paint is their LCP. Font downloads that start earlier sit on the LCP
  // critical path even though font-display never blocks it. The loader chunk
  // itself counts too: requested two frames after the commit, it landed before
  // the legal pages' text (which waits for its document) and was the last node
  // of their simulated LCP (H18c). So import it once the largest paint has
  // settled; the loader then registers the faces at idle after its own wait.
  useAfterLargestPaint(translationsReady, () => {
    void import("../utils/fontLoader").then(({ loadPublicFonts, loadAppFonts }) => {
      loadPublicFonts();
      loadAppFonts();
    });
  });

  const dehydratedState = propDehydratedState ?? getDehydratedState();

  // Every lazy page has its own Suspense and error boundary (see `page`). The
  // outer Suspense is only a safety net; nothing above the guard suspends.
  const routesContent = (
    <Suspense fallback={fallback}>
      <Routes>
        <Route element={<ProtectedRoute />}>
          <Route path="admin/password-update" element={page(<AdminPasswordUpdate />)} />
          <Route element={<MainLayout />}>
            <Route index element={page(<Home />)} />
            <Route path="calendar" element={page(<Calendar />)} />
            <Route path="journal" element={page(<Journal />)} />
            <Route path="sessions/:id" element={page(<SessionDetail />)} />
            <Route path="sessions/:id/correct" element={page(<CorrectWorkout />)} />
            <Route path="log" element={page(<Log />)} />
            <Route path="start" element={page(<StartWorkout />)} />
            <Route path="start/:id" element={page(<LiveWorkout />)} />
            <Route path="insights" element={page(<Insights />)} />
            <Route path="library" element={page(<Library />)} />
            <Route path="dashboard" element={page(<Dashboard />)} />
            <Route path="badges" element={page(<Badges />)} />
            <Route path="points" element={page(<PointsHistory />)} />
            <Route path="social" element={page(<Social />)} />
            <Route path="shared" element={page(<SharedWorkout />)} />
            <Route path="settings" element={page(<Settings />)} />
            <Route path="terms" element={page(<Terms />)} />
            <Route path="privacy" element={page(<Privacy />)} />
            <Route path="cookie" element={page(<Cookie />)} />
            <Route path="terms-reacceptance" element={page(<TermsReacceptance />)} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Route>
        <Route path="/login/*" element={<AfterSignIn />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );

  return (
    <QueryClientProvider client={queryClient}>
      {!translationsReady ? (
        fallback
      ) : dehydratedState ? (
        <HydrationBoundary state={dehydratedState}>{routesContent}</HydrationBoundary>
      ) : (
        routesContent
      )}
    </QueryClientProvider>
  );
};

export default ProtectedRoutes;
