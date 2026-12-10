import { COMPANY } from "./company";
import { legalAr } from "./ar";
import { legalFr } from "./fr";
import { legalEn } from "./en";
import type { CompanyInfo, LegalDoc, LegalSlug, LegalTexts } from "./types";

export { LEGAL_SLUGS } from "./types";
export type { LegalSlug, LegalDoc, LegalSection, LegalBlock } from "./types";

const BUILDERS: Record<string, (c: CompanyInfo) => LegalTexts> = {
  ar: legalAr,
  fr: legalFr,
  en: legalEn,
};

const UI: Record<string, { updated: string; toc: string; dateLocale: string }> =
  {
    ar: {
      updated: "آخر تحديث",
      toc: "محتويات الصفحة",
      dateLocale: "ar-DZ-u-nu-latn",
    },
    fr: {
      updated: "Dernière mise à jour",
      toc: "Sommaire",
      dateLocale: "fr-FR",
    },
    en: { updated: "Last updated", toc: "On this page", dateLocale: "en-GB" },
  };

export function getLegalDoc(
  locale: string,
  slug: LegalSlug,
  contact: Pick<CompanyInfo, "email" | "phone" | "address">
): {
  doc: LegalDoc;
  updatedLabel: string;
  tocLabel: string;
  updatedDate: string;
} {
  const lang = locale in BUILDERS ? locale : "ar";
  const ui = UI[lang];
  const company: CompanyInfo = { ...COMPANY, ...contact };

  return {
    doc: BUILDERS[lang](company)[slug],
    updatedLabel: ui.updated,
    tocLabel: ui.toc,
    updatedDate: new Intl.DateTimeFormat(ui.dateLocale, {
      dateStyle: "long",
      timeZone: "UTC",
    }).format(new Date(COMPANY.lastUpdated)),
  };
}
