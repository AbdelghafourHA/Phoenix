import { randomBytes } from "crypto";

// No 0/O or 1/I: the number is read aloud and typed by people.
// 32 characters: each random byte maps to one character without bias.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

// "PM-7K3F9QXD": one number for the whole checkout (all its seller packages)
export const generateOrderNumber = (): string => {
  const bytes = randomBytes(8);
  let code = "";
  for (const byte of bytes) code += ALPHABET[byte % ALPHABET.length];
  return `PM-${code}`;
};

export const ORDER_NUMBER_REGEX = /^PM-[A-HJ-NP-Z2-9]{8}$/;
