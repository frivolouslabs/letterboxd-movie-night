// Vote codes: 5 characters, no look-alikes (no 0/O, 1/I), easy to read off a TV.
const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function newCode() {
  const b = crypto.getRandomValues(new Uint8Array(5));
  return Array.from(b, (n) => ABC[n % ABC.length]).join("");
}

export function normCode(s) {
  const c = String(s ?? "").trim().toUpperCase();
  return /^[A-HJ-NP-Z2-9]{5}$/.test(c) ? c : null;
}
