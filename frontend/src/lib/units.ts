/** Money is stored as whole rupees. Shows ₹1,20,000 (Indian grouping). */
export function formatRupees(amount: number): string {
  return '₹' + Math.round(amount).toLocaleString('en-IN')
}

/** Acres per bigha differs by district; the factor comes from District.bighaToAcre. */
export function bighaToAcres(bigha: number, bighaToAcre: number): number {
  return Math.round(bigha * bighaToAcre * 100) / 100
}

export function acresToBigha(acres: number, bighaToAcre: number): number {
  return Math.round((acres / bighaToAcre) * 100) / 100
}

export function formatAcres(acres: number): string {
  return `${acres.toFixed(2).replace(/\.?0+$/, '')} acres`
}

/** 10 digits, starting 6-9 (Indian mobile). */
export const PHONE_REGEX = /^[6-9]\d{9}$/
