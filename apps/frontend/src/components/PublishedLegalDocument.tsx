import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ensureLegalTranslationsLoaded } from "../i18n/config";
import type { LegalDocumentType } from "../i18n/legalStrings";
import { getPublishedLegalDocument, type PublishedLegalDocumentContent } from "../services/api";
import LegalDocumentShell from "./LegalDocumentShell";
import { takePrefetchedLegalDocument } from "../utils/authenticatedPrefetch";

interface PublishedLegalDocumentProps {
  documentType: LegalDocumentType;
  title: React.ReactNode;
  footerAction?: React.ReactNode;
}

function naturalKeyParts(value: string): Array<string | number> {
  return value
    .split(/(\d+)/)
    .filter(Boolean)
    .map((part) => {
      const numeric = Number(part);
      return Number.isNaN(numeric) ? part : numeric;
    });
}

function compareNatural(a: string, b: string): number {
  const left = naturalKeyParts(a);
  const right = naturalKeyParts(b);
  const length = Math.max(left.length, right.length);

  for (let index = 0; index < length; index += 1) {
    const l = left[index];
    const r = right[index];
    if (l === undefined) {
      return -1;
    }
    if (r === undefined) {
      return 1;
    }
    if (l === r) {
      continue;
    }
    if (typeof l === "number" && typeof r === "number") {
      return l - r;
    }
    return String(l).localeCompare(String(r));
  }
  return 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function renderTable(value: Record<string, unknown>, key: string): React.ReactNode {
  const headers = isRecord(value.headers) ? Object.values(value.headers) : [];
  const rows = isRecord(value.rows) ? Object.values(value.rows) : [];

  if (headers.length === 0 || rows.length === 0) {
    return null;
  }

  return (
    <div key={key} data-component="legal-table-scroll">
      <table data-component="legal-table">
        <thead>
          <tr>
            {headers.map((header, index) => (
              <th key={index}>{String(header)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => {
            const cells = isRecord(row) ? Object.values(row) : [row];
            return (
              <tr key={rowIndex}>
                {cells.map((cell, cellIndex) => (
                  <td key={cellIndex}>{String(cell)}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function renderArray(value: unknown[], key: string): React.ReactNode {
  return (
    <ul key={key} className="list">
      {value.map((item, index) => {
        if (isRecord(item)) {
          const itemTitle = typeof item.title === "string" ? item.title : null;
          const content = typeof item.content === "string" ? item.content : null;
          if (itemTitle || content) {
            return (
              <li key={index} className="list-item">
                {itemTitle ? <strong>{itemTitle}</strong> : null}
                {itemTitle && content ? " " : null}
                {content}
              </li>
            );
          }
          return (
            <li key={index} className="list-item">
              {renderObject(item, `${key}-${index}`, false)}
            </li>
          );
        }
        return (
          <li key={index} className="list-item">
            {String(item)}
          </li>
        );
      })}
    </ul>
  );
}

function renderObject(
  value: Record<string, unknown>,
  key: string,
  section: boolean,
): React.ReactNode {
  if ("headers" in value && "rows" in value) {
    return renderTable(value, key);
  }

  const itemTitle = typeof value.title === "string" ? value.title : null;
  const entries = Object.entries(value).filter(([childKey]) => childKey !== "title");

  const body = entries.map(([childKey, childValue]) =>
    renderValue(childValue, `${key}-${childKey}`, childKey),
  );

  if (section || itemTitle) {
    return (
      <section key={key} className="section">
        {itemTitle ? <h2 className="section-title">{itemTitle}</h2> : null}
        {body}
      </section>
    );
  }

  return <React.Fragment key={key}>{body}</React.Fragment>;
}

function renderValue(value: unknown, key: string, sourceKey: string): React.ReactNode {
  if (value === null || value === undefined) {
    return null;
  }
  if (Array.isArray(value)) {
    return renderArray(value, key);
  }
  if (isRecord(value)) {
    return renderObject(value, key, /^section\d+$/i.test(sourceKey));
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return (
      <p key={key} className="section-text">
        {String(value)}
      </p>
    );
  }
  return null;
}

function documentBody(content: Record<string, unknown>): React.ReactNode {
  // Legal text is an explicit document schema. UI labels, consent actions,
  // status messages and translation metadata are not document paragraphs.
  return Object.entries(content)
    .filter(([key]) => /^(?:intro\d*|section\d+)$/i.test(key))
    .sort(([a], [b]) => compareNatural(a, b))
    .map(([key, value]) => renderValue(value, `legal-${key}`, key));
}

const resolveEffectiveDate = (
  publication: PublishedLegalDocumentContent | null,
  content: Record<string, unknown> | null,
  language: string,
): string | null => {
  const localizedDate = content?.effectiveDateValue ?? content?.effectiveDate;
  if (publication?.legacyWithoutSnapshot) {
    return typeof localizedDate === "string" || typeof localizedDate === "number"
      ? String(localizedDate)
      : null;
  }
  if (publication?.effectiveAt) {
    return new Date(publication.effectiveAt).toLocaleDateString(language);
  }
  return typeof localizedDate === "string" || typeof localizedDate === "number"
    ? String(localizedDate)
    : null;
};

export const PublishedLegalDocument: React.FC<PublishedLegalDocumentProps> = ({
  documentType,
  title,
  footerAction,
}) => {
  const { i18n, t } = useTranslation();
  const [publication, setPublication] = useState<PublishedLegalDocumentContent | null>(null);
  const [legacyContent, setLegacyContent] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const language = useMemo(() => i18n.language.split("-")[0] || "en", [i18n.language]);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setLoadFailed(false);
      try {
        const current = await takePrefetchedLegalDocument(documentType, language, () =>
          getPublishedLegalDocument(documentType, language),
        );
        if (cancelled) {
          return;
        }
        setPublication(current);

        if (current.legacyWithoutSnapshot || !current.content) {
          await ensureLegalTranslationsLoaded(documentType);
          if (cancelled) {
            return;
          }
          const translationBundle = i18n.getResourceBundle(language, "translation") as unknown;
          const legacyDocument =
            isRecord(translationBundle) && isRecord(translationBundle[documentType])
              ? translationBundle[documentType]
              : null;
          setLegacyContent(legacyDocument);
        } else {
          setLegacyContent(null);
        }
      } catch {
        if (!cancelled) {
          setPublication(null);
          setLegacyContent(null);
          setLoadFailed(true);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [documentType, i18n, language]);

  const content = publication?.content ?? legacyContent;
  const effectiveDate = resolveEffectiveDate(publication, content, language);

  if (loading) {
    return (
      <LegalDocumentShell title={title}>
        <p role="status">{t("common.loading")}</p>
      </LegalDocumentShell>
    );
  }

  if (loadFailed || !content) {
    return (
      <LegalDocumentShell title={title}>
        <p role="alert">{t("common.error")}</p>
      </LegalDocumentShell>
    );
  }

  const authoritativeTitle =
    typeof content.title === "string" && content.title.trim() ? content.title : title;

  return (
    <LegalDocumentShell
      title={authoritativeTitle}
      effectiveDate={effectiveDate}
      version={publication?.legacyWithoutSnapshot ? undefined : publication?.version}
      footerAction={footerAction}
    >
      {documentBody(content)}
    </LegalDocumentShell>
  );
};

export default PublishedLegalDocument;
