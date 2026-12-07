import { randomInt } from "crypto";
import { MIN_PASSWORD_LENGTH } from "./password-rules";

// Letters and digits that can't be mistaken for one another when read from an email (no I, l, O, o, 0 or 1).
const CHARACTERS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

/**
 * A one-time password for a new or reset account. It comes from a cryptographic random source (Math.random is
 * not one) and has no fixed prefix: 12 characters from 56 is about 70 bits. That is also the shortest password anyone
 * may choose (lib/password-rules.ts).
 */
export function generateTempPassword(length = MIN_PASSWORD_LENGTH): string {
  let password = "";
  for (let i = 0; i < length; i++) {
    password += CHARACTERS[randomInt(CHARACTERS.length)];
  }
  return password;
}
