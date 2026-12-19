// Aadhaar numbers: 12 digits, the first 2-9, the last a Verhoeff check digit.
// The app checks the number, then keeps only the last 4 digits.

const D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];
const INV = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];

function verhoeff(digits: string, withCheck: boolean) {
  let c = 0;
  const xs = digits.split("").reverse().map(Number);
  xs.forEach((d, i) => { c = D[c][P[(i + (withCheck ? 0 : 1)) % 8][d]]; });
  return c;
}

/** The check digit to put after 11 digits. */
export const aadhaarCheckDigit = (first11: string) => INV[verhoeff(first11, false)];

/** True for a well-formed Aadhaar number. Spaces are allowed. */
export function isAadhaar(value: string) {
  const n = value.replace(/\s/g, "");
  return /^[2-9]\d{11}$/.test(n) && verhoeff(n, true) === 0;
}
