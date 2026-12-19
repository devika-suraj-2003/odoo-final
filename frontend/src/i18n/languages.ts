/** Languages farmers and operators can pick. Office-only text falls back to Hindi, then English. */
export const LANGUAGES = [
  { code: 'en', name: 'English', speech: 'en-IN' },
  { code: 'hi', name: 'हिंदी', speech: 'hi-IN' },
  { code: 'pa', name: 'ਪੰਜਾਬੀ', speech: 'pa-IN' },
  { code: 'bho', name: 'भोजपुरी', speech: 'hi-IN' },
  { code: 'mwr', name: 'मारवाड़ी', speech: 'hi-IN' },
  { code: 'bgc', name: 'हरियाणवी', speech: 'hi-IN' },
] as const

export type Lang = (typeof LANGUAGES)[number]['code']
export const isLang = (v: string | null): v is Lang => LANGUAGES.some((l) => l.code === v)
export const langInfo = (code: Lang) => LANGUAGES.find((l) => l.code === code)!

const SPEECH_KEY = 'dharti.lang'
/** Speech recognition language for the chosen app language. Bhojpuri, Marwari and Haryanvi use Hindi. */
export function speechLang(): string {
  const v = localStorage.getItem(SPEECH_KEY)
  return isLang(v) && v !== 'en' ? langInfo(v).speech : 'hi-IN'
}
