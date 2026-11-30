import { createHash, randomBytes } from "node:crypto";

const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

/** A short random id for rows and addresses (12 characters, about 60 bits). */
export function newId(length = 12): string {
  const bytes = randomBytes(length);
  let id = "";
  for (let i = 0; i < length; i++) id += ALPHABET[bytes[i] % ALPHABET.length];
  return id;
}

/** A secret for a link or a cookie: 32 random bytes, safe in an address. */
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Only the hash of a secret is stored, so a copy of the database opens nothing. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
