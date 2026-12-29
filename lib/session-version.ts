/** A missing or unreadable session version counts as 0, so older cookies still match a new account. */
export const readSessionVersion = (value: unknown): number => {
  const n = typeof value === "number" ? value : parseInt(String(value ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
