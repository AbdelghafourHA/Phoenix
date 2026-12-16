// CSV format of the products import / export.
// This file only knows about the FORMAT (columns, reading and writing CSV text,
// numbers). The rules about products live in controllers/productImportController.ts.

// One row = one variant. A product with several variants uses several rows.
export const CSV_COLUMNS = [
  "product_id", // empty = new product, filled = update this product
  "product_ref", // any word that groups the rows of ONE new product
  "name",
  "name_fr", // optional: the French name
  "name_en", // optional: the English name
  "description_ar",
  "description_fr",
  "description_en",
  "category", // slug or name (Arabic, French or English)
  "subcategory",
  "audience", // men | women | kids | unisex
  "brand",
  "base_price",
  "status", // active | draft
  "images", // links separated by |
  "option1_name",
  "option1_value",
  "option2_name",
  "option2_value",
  "option3_name",
  "option3_value",
  "sku",
  "price",
  "stock",
  "variant_images", // links separated by |
] as const;

export type CsvColumn = (typeof CSV_COLUMNS)[number];

// Limits (an import must never be able to slow the server down)
export const MAX_CSV_CHARS = 1_500_000;
export const MAX_CSV_ROWS = 1000;
export const MAX_IMPORT_PRODUCTS = 300;

// A problem with the FILE itself (not with one product). The code is translated
// by the dashboard, so it must stay a short stable word.
export class CsvFormatError extends Error {
  code: string;
  params: Record<string, string | number>;

  constructor(code: string, params: Record<string, string | number> = {}) {
    super(code);
    this.name = "CsvFormatError";
    this.code = code;
    this.params = params;
  }
}

// Excel adds an invisible mark at the start of UTF-8 files
export const stripBom = (text: string): string =>
  text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

// "sep=;" on the first line is a hint that Excel understands (we write it too)
export const readSeparatorHint = (
  text: string
): { text: string; delimiter: string | null } => {
  const match = text.match(/^sep=(.)\r?\n/i);
  if (!match) return { text, delimiter: null };
  return { text: text.slice(match[0].length), delimiter: match[1] };
};

// Excel in French / Arabic uses ";", English uses ",". The header line tells.
export const detectDelimiter = (text: string): string => {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const counts: [string, number][] = [
    [",", firstLine.split(",").length],
    [";", firstLine.split(";").length],
    ["\t", firstLine.split("\t").length],
  ];
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 1 ? counts[0][0] : ",";
};

// Reads CSV text (RFC 4180): quoted cells, "" for a quote, line breaks inside
// quotes, \r\n or \n between rows.
export const parseCsv = (text: string, delimiter: string): string[][] => {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
    } else if (char === '"' && cell === "") {
      inQuotes = true;
    } else if (char === delimiter) {
      row.push(cell);
      cell = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  if (inQuotes) throw new CsvFormatError("badQuote");
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
};

// "Prix de base" / "base-price" / " Base_Price " -> base_price
export const normalizeHeader = (header: string): string =>
  stripBom(header)
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");

const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩";
const EXTENDED_ARABIC_INDIC = "۰۱۲۳۴۵۶۷۸۹";

// Reads a number typed by a person: "1500", "1 500", "1500,50", "١٥٠٠"...
// Returns null when it is not a number.
export const parseNumber = (text: string): number | null => {
  let value = text
    .replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(EXTENDED_ARABIC_INDIC.indexOf(d)))
    .replace(/[\s  ]/g, "")
    .replace(/٫/g, ".") // Arabic decimal mark
    .replace(/٬/g, ","); // Arabic thousands mark

  if (value === "") return null;

  if (value.includes(",") && value.includes(".")) {
    value = value.replace(/,/g, ""); // 1,500.50 -> 1500.50
  } else if (value.includes(",")) {
    value = value.replace(",", "."); // 1500,50 -> 1500.50
  }

  if (!/^\d+(\.\d+)?$/.test(value)) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

// A text that starts with = + - @ would be run as a formula by Excel. When we
// WRITE a file we put a ' in front, and when we READ it we take it away again.
const FORMULA_START = /^[=+\-@\t\r]/;

export const protectFormula = (value: string): string =>
  FORMULA_START.test(value) ? `'${value}` : value;

export const unprotectFormula = (value: string): string =>
  /^'[=+\-@\t\r]/.test(value) ? value.slice(1) : value;

// Writes CSV text: ";" between cells, \r\n between rows, a BOM and the "sep=;"
// hint so Excel opens Arabic and French letters correctly on any computer.
export const buildCsv = (
  rows: (string | number | null | undefined)[][]
): string => {
  const delimiter = ";";
  const quote = (value: string | number | null | undefined): string => {
    const text = value === null || value === undefined ? "" : String(value);
    return /[";\r\n]/.test(text) || text !== text.trim()
      ? `"${text.replace(/"/g, '""')}"`
      : text;
  };

  return (
    "﻿" +
    `sep=${delimiter}\r\n` +
    rows.map((row) => row.map(quote).join(delimiter)).join("\r\n") +
    "\r\n"
  );
};
