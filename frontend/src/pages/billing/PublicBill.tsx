import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router-dom'
import { Phone } from 'lucide-react'
import { api } from '@/api/api'
import { QueryState } from '@/components/QueryState'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/I18nProvider'
import { BillSheet } from './BillSheet'

/** The link in the farmer's SMS. No login, read only. */
export function PublicBill() {
  const { t, lang, setLang } = useT()
  const token = useParams().token ?? ''
  const q = useQuery({ queryKey: ['public-bill', token], queryFn: () => api.khata.publicBill(token) })
  return (
    <div className="app-bg min-h-svh px-3 py-6">
      <div className="mx-auto max-w-2xl">
        <div className="mb-3 flex justify-end">
          <Button size="sm" variant="outline" onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}>{lang === 'en' ? 'हिंदी' : 'English'}</Button>
        </div>
        <QueryState query={q}>{(bill) => <BillSheet bill={bill} />}</QueryState>
        <div className="mt-4 text-center">
          <Button variant="outline" asChild><a href="tel:+919000000002"><Phone /> {t('bill.callOffice')}</a></Button>
        </div>
      </div>
    </div>
  )
}
