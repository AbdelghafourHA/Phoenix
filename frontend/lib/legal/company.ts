// ONE place for everything the legal pages need to know about the company.
// Email, phone and address are NOT here: they come from the Footer texts in
// messages/*.json (the same ones the footer and the contact page show).
//
// 1) Replace the three "[...]" values with the real company details.
// 2) Change the numbers below if the business rules are different.
//
// Every legal page reads these values, so you never edit the long texts.

export const COMPANY = {
  legalName: "[PHOENIX]",
  registerNumber: "[Trade register (RC) number]",
  taxId: "[Tax identification (NIF) number]",

  // Business rules shown in the texts
  returnDays: 7, // days after receiving a product to ask for a return
  refundDays: 14, // days to refund once the returned product is received
  deliveryMinDays: 2, // usual delivery time, working days
  deliveryMaxDays: 7,

  // Date shown as "Last updated" (YYYY-MM-DD). Change it when you edit a text.
  lastUpdated: "2026-12-10",
} as const;

// Warns in the server logs (once per page render) if a "[...]" value was never replaced
export function warnIfPlaceholders(): void {
  if (process.env.NODE_ENV !== "production") return;
  const missing = Object.entries(COMPANY)
    .filter(([, v]) => typeof v === "string" && v.startsWith("["))
    .map(([k]) => k);
  if (missing.length > 0) {
    console.warn(
      `[legal] Company details not filled in lib/legal/company.ts: ${missing.join(
        ", "
      )}`
    );
  }
}
