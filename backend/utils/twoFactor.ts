import crypto from "crypto";

// Two-factor login with an authenticator app (Google Authenticator, Microsoft
// Authenticator, Authy, 2FAS...). It follows the public standards, so every
// one of those apps works:
//   - RFC 4226 / RFC 6238: 6-digit code, HMAC-SHA1, a new code every 30 seconds
//   - RFC 4648: the key is shown in base32
// No library is used: it is 100 lines of Node's own `crypto`, tested against
// the official test values of the RFC (see the tests that come with it).

export const TOTP_DIGITS = 6;
export const TOTP_PERIOD = 30; // seconds
// A code is also accepted one step before and one step after the current one,
// because the clock of the phone is never exactly the clock of the server.
export const TOTP_WINDOW = 1;

// ---------------------------------------------------------------- base32

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export const base32Encode = (buf: Buffer): string => {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
};

export const base32Decode = (text: string): Buffer => {
  const clean = text.replace(/[\s=-]/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx === -1) throw new Error("Invalid base32 character");
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
};

// A fresh random key: 20 bytes (160 bits, the size HMAC-SHA1 wants) = 32 letters
export const generateSecret = (): string =>
  base32Encode(crypto.randomBytes(20));

// ------------------------------------------------------------------ TOTP

// The code of one 30-second step (RFC 4226 "dynamic truncation")
export const hotp = (secret: Buffer, counter: number): string => {
  const msg = Buffer.alloc(8);
  // The counter is 8 bytes big-endian. Steps fit easily in 53 bits.
  msg.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  msg.writeUInt32BE(counter % 0x100000000, 4);
  const hmac = crypto.createHmac("sha1", secret).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin =
    ((hmac[offset] & 0x7f) << 24) |
    (hmac[offset + 1] << 16) |
    (hmac[offset + 2] << 8) |
    hmac[offset + 3];
  return String(bin % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, "0");
};

export const stepOf = (nowMs: number = Date.now()): number =>
  Math.floor(nowMs / 1000 / TOTP_PERIOD);

export const totpAt = (
  secretBase32: string,
  nowMs: number = Date.now()
): string => hotp(base32Decode(secretBase32), stepOf(nowMs));

const safeEqual = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

// Is this code right for the key? Returns the step it matched, or null.
// Only steps AFTER `lastStep` are accepted: a code can never be used twice,
// even if someone saw it over the shoulder of the admin.
export const verifyTotp = (
  secretBase32: string,
  code: string,
  lastStep: number = 0,
  nowMs: number = Date.now()
): number | null => {
  const clean = String(code).replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean)) return null;

  let secret: Buffer;
  try {
    secret = base32Decode(secretBase32);
  } catch {
    return null;
  }

  const current = stepOf(nowMs);
  let matched: number | null = null;
  // Every step is checked (no early exit) so the time taken does not tell
  // which step was close.
  for (let s = current - TOTP_WINDOW; s <= current + TOTP_WINDOW; s++) {
    if (s <= lastStep) continue;
    if (safeEqual(hotp(secret, s), clean) && (matched === null || s > matched)) {
      matched = s;
    }
  }
  return matched;
};

// The link that the QR code holds. The authenticator app reads it.
export const otpauthUrl = (
  secretBase32: string,
  accountEmail: string,
  issuer = "Phoenix Mall"
): string => {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(
    accountEmail
  )}`;
  const params = new URLSearchParams({
    secret: secretBase32,
    issuer,
    algorithm: "SHA1",
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
};

// ------------------------------------------- keeping the key in the database

// The key of the authenticator is NOT stored in clear: it is locked with
// AES-256-GCM using TWO_FACTOR_KEY (an environment variable). Someone who
// only gets a copy of the database cannot make the codes.
const MIN_KEY_LENGTH = 32;

export const twoFactorKeyReady = (): boolean =>
  (process.env.TWO_FACTOR_KEY ?? "").length >= MIN_KEY_LENGTH;

const lockKey = (): Buffer => {
  const raw = process.env.TWO_FACTOR_KEY ?? "";
  if (raw.length < MIN_KEY_LENGTH) {
    throw new Error("TWO_FACTOR_KEY is missing or shorter than 32 characters");
  }
  // sha256 turns any text into exactly 32 bytes
  return crypto.createHash("sha256").update(`phoenix-2fa:${raw}`).digest();
};

// "v1.<iv>.<tag>.<data>" (each part base64url)
export const encryptSecret = (secretBase32: string): string => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", lockKey(), iv);
  const data = Buffer.concat([
    cipher.update(secretBase32, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    "v1",
    iv.toString("base64url"),
    tag.toString("base64url"),
    data.toString("base64url"),
  ].join(".");
};

// Returns null when it cannot be opened (wrong key, damaged value)
export const decryptSecret = (stored: string): string | null => {
  try {
    const [version, iv, tag, data] = String(stored).split(".");
    if (version !== "v1" || !iv || !tag || !data) return null;
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      lockKey(),
      Buffer.from(iv, "base64url")
    );
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    const text = Buffer.concat([
      decipher.update(Buffer.from(data, "base64url")),
      decipher.final(),
    ]).toString("utf8");
    return text;
  } catch {
    return null;
  }
};

// ----------------------------------------------------------- backup codes

// If the phone is lost, one of these (each works ONCE) lets the admin in.
// No 0/O/1/I/L: they are easy to read wrongly on paper.
const BACKUP_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const BACKUP_CODE_COUNT = 8;

const randomFrom = (alphabet: string, length: number): string => {
  let out = "";
  for (let i = 0; i < length; i++) {
    out += alphabet[crypto.randomInt(alphabet.length)];
  }
  return out;
};

export const generateBackupCodes = (): string[] =>
  Array.from(
    { length: BACKUP_CODE_COUNT },
    () => `${randomFrom(BACKUP_ALPHABET, 5)}-${randomFrom(BACKUP_ALPHABET, 5)}`
  );

// "abcde 12345", "ABCDE12345" and "ABCDE-12345" are the same code
export const normalizeBackupCode = (code: string): string =>
  String(code).replace(/[\s-]/g, "").toUpperCase();

export const looksLikeBackupCode = (code: string): boolean =>
  /^[A-Z0-9]{10}$/.test(normalizeBackupCode(code));

// Same kind of hash as the sessions use (SHA-256): the codes are random and
// long enough that a plain hash is safe, and the clear code is never stored.
export const hashBackupCode = (code: string): string =>
  crypto
    .createHash("sha256")
    .update(`backup:${normalizeBackupCode(code)}`)
    .digest("hex");

// A 6-digit code from the app (spaces allowed), as opposed to a backup code
export const looksLikeTotpCode = (code: string): boolean =>
  /^\d{6}$/.test(String(code).replace(/\s/g, ""));
