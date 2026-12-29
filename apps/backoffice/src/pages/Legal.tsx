import type React from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Button } from "@fitvibe/ui";
import { useUiText } from "../i18n/ui";
import { legalApi, type LegalDocumentType } from "../services/api";
import LegalPublications from "./legal/LegalPublications";
import LegalTexts from "./legal/LegalTexts";
import LegalValues from "./legal/LegalValues";

const SECTIONS = { values: LegalValues, texts: LegalTexts, publications: LegalPublications };
type SectionName = keyof typeof SECTIONS;
const SECTION_NAMES = Object.keys(SECTIONS) as SectionName[];

/** Where a legal officer reviews and changes what has a legal effect (ADR-080). */
const LegalPage: React.FC = () => {
  const t = useUiText();
  const [params, setParams] = useSearchParams();
  const section = SECTION_NAMES.find((name) => name === params.get("section")) ?? "values";
  const Section = SECTIONS[section];
  const { data: unpublished } = useQuery({
    queryKey: ["legal", "unpublished"],
    queryFn: legalApi.unpublishedChanges,
  });
  const waiting = (Object.keys(unpublished ?? {}) as LegalDocumentType[]).filter(
    (documentType) => unpublished?.[documentType],
  );

  return (
    <div className="grid grid--gap-lg">
      <div>
        <h1 className="admin-page-title">{t("legal.title")}</h1>
        <p className="text-secondary">{t("legal.description")}</p>
        <p className="text-secondary">{t("legal.lawyerNote")}</p>
      </div>
      {waiting.length > 0 ? (
        <p role="status" className="alert">
          {t("legal.unpublished", {
            documents: waiting
              .map((documentType) => t(`legal.document.${documentType}`))
              .join(", "),
          })}
        </p>
      ) : null}
      <nav aria-label={t("legal.sections")} className="flex flex--wrap flex--gap-sm">
        {SECTION_NAMES.map((name) => (
          <Button
            key={name}
            type="button"
            variant={name === section ? "primary" : "secondary"}
            aria-current={name === section ? "page" : undefined}
            onClick={() => setParams({ section: name }, { replace: true })}
          >
            {t(`legal.section.${name}`)}
          </Button>
        ))}
      </nav>
      <Section />
    </div>
  );
};

export default LegalPage;
