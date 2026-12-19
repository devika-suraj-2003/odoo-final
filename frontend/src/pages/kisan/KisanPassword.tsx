import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2, LockKeyhole } from 'lucide-react'
import { toast } from 'sonner'
import { toApiError } from '@/api/api'
import { farmerApi } from '@/api/farmerApi'
import { Button } from '@/components/ui/button'
import { PasswordInput } from '@/components/ui/password-input'
import { Label } from '@/components/ui/label'
import { useT } from '@/i18n/I18nProvider'

/** After an OTP login: the farmer picks a password for next time. */
export function KisanPassword() {
  const { t } = useT()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (password.length < 6) return setError(t('kisan.passShort'))
    if (password !== confirm) return setError(t('kisan.passMismatch'))
    setBusy(true)
    setError(null)
    try {
      await farmerApi.setPassword(password)
      toast.success(t('kisan.passSaved'))
      navigate('/kisan', { replace: true })
    } catch (err) {
      setError(toApiError(err).error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} className="mx-auto max-w-md space-y-4 rounded-xl border bg-card p-8 shadow-soft">
      <span className="grid size-12 place-items-center rounded-2xl bg-green-50 text-green-700"><LockKeyhole className="size-6" /></span>
      <h1 className="text-xl font-semibold">{t('kisan.setPassword')}</h1>
      <p className="text-sm text-muted-foreground">{t('kisan.setPasswordSub')}</p>
      <div className="space-y-1.5">
        <Label htmlFor="k-new">{t('kisan.newPassword')}</Label>
        <PasswordInput id="k-new" autoComplete="new-password" className="h-12" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="k-confirm">{t('kisan.confirmPassword')}</Label>
        <PasswordInput id="k-confirm" autoComplete="new-password" className="h-12" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </div>
      {error && <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      <Button type="submit" className="h-12 w-full text-base" disabled={busy}>{busy && <Loader2 className="animate-spin" />} {t('kisan.savePassword')}</Button>
      <Button type="button" variant="ghost" className="w-full" onClick={() => navigate('/kisan', { replace: true })}>{t('kisan.later')}</Button>
    </form>
  )
}
