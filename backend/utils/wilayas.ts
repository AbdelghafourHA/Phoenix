import rawWilayas from "../data/Willaya.json";

// The official list of wilayas and communes (backend/data/willaya.json).
// It is the ONLY source of names: the database only stores the delivery
// prices and the on/off switch of each wilaya (models/ShippingZone.ts).

export interface Commune {
  id: number;
  nameFr: string;
  nameAr: string;
}

export interface Wilaya {
  wilayaCode: number;
  nameFr: string;
  nameAr: string;
  communes: Commune[];
}

const isCommune = (value: any): boolean =>
  Number.isInteger(value?.id) &&
  typeof value?.nameFr === "string" &&
  typeof value?.nameAr === "string";

const isWilaya = (value: any): boolean =>
  Number.isInteger(value?.wilayaCode) &&
  typeof value?.nameFr === "string" &&
  typeof value?.nameAr === "string" &&
  Array.isArray(value?.communes);

const source = rawWilayas as unknown as any[];

// Built once when the server starts. A malformed entry is skipped (and
// reported), it never breaks the server.
const wilayas: Wilaya[] = source
  .filter(isWilaya)
  .map((wilaya) => ({
    wilayaCode: wilaya.wilayaCode as number,
    nameFr: wilaya.nameFr as string,
    nameAr: wilaya.nameAr as string,
    communes: (wilaya.communes as any[]).filter(isCommune).map((commune) => ({
      id: commune.id as number,
      nameFr: commune.nameFr as string,
      nameAr: commune.nameAr as string,
    })),
  }))
  .sort((a, b) => a.wilayaCode - b.wilayaCode);

if (wilayas.length !== source.length) {
  console.warn(
    `⚠️ willaya.json: ${
      source.length - wilayas.length
    } malformed wilaya(s) skipped`
  );
}

const wilayaByCode = new Map<number, Wilaya>(
  wilayas.map((wilaya) => [wilaya.wilayaCode, wilaya])
);

// wilaya code -> (commune id -> commune)
const communesByWilaya = new Map<number, Map<number, Commune>>(
  wilayas.map((wilaya) => [
    wilaya.wilayaCode,
    new Map<number, Commune>(
      wilaya.communes.map((commune) => [commune.id, commune])
    ),
  ])
);

export const getWilayas = (): readonly Wilaya[] => wilayas;

export const getWilaya = (code: number): Wilaya | undefined =>
  wilayaByCode.get(code);

// A commune is only valid INSIDE its own wilaya
export const getCommune = (
  wilayaCode: number,
  communeId: number
): Commune | undefined => communesByWilaya.get(wilayaCode)?.get(communeId);
