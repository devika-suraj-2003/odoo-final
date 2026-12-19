import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import en from './en.json'
import hi from './hi.json'
import pa from './pa.json'
import bho from './bho.json'
import mwr from './mwr.json'
import bgc from './bgc.json'
import { isLang, type Lang } from './languages'

export type { Lang }
const dictionaries: Record<Lang, Record<string, string>> = { en, hi, pa, bho, mwr, bgc }
const LANG_KEY = 'dharti.lang'

interface I18nValue {
  lang: Lang
  setLang: (lang: Lang) => void
  /** t('nav.today') -> label in the current language; falls back to Hindi (for the regional languages), English, then the key. */
  t: (key: string, vars?: Record<string, string | number>) => string
}

const I18nContext = createContext<I18nValue | null>(null)

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => { const v = localStorage.getItem(LANG_KEY); return isLang(v) ? v : 'en' })

  const setLang = useCallback((next: Lang) => {
    localStorage.setItem(LANG_KEY, next)
    document.documentElement.lang = next
    setLangState(next)
  }, [])

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      let text = dictionaries[lang][key] ?? (lang !== 'en' ? dictionaries.hi[key] : undefined) ?? dictionaries.en[key] ?? key
      if (vars) for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, String(v))
      return text
    },
    [lang],
  )

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useT() {
  const ctx = useContext(I18nContext)
  if (!ctx) throw new Error('useT must be used inside I18nProvider')
  return ctx
}
