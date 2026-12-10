// A paragraph is a string, a bullet list is an array of strings.
export type LegalBlock = string | string[];

export interface LegalSection {
  title: string;
  body: LegalBlock[];
}

export interface LegalDoc {
  title: string;
  intro: string;
  sections: LegalSection[];
}

export const LEGAL_SLUGS = ["terms", "privacy", "returns", "delivery"] as const;
export type LegalSlug = (typeof LEGAL_SLUGS)[number];

// Everything a text needs to fill in (company + footer contact details)
export interface CompanyInfo {
  legalName: string;
  registerNumber: string;
  taxId: string;
  email: string;
  phone: string;
  address: string;
  returnDays: number;
  refundDays: number;
  deliveryMinDays: number;
  deliveryMaxDays: number;
}

export type LegalTexts = Record<LegalSlug, LegalDoc>;
