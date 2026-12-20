import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BadgeIndianRupee, BookOpenText, CalendarCheck, KeyRound, Loader2, MessageSquareText, Sprout } from 'lucide-react'
import { toApiError } from '@/api/api'
import { farmerApi, saveFarmerSession, type FarmerCode, type FarmerField, type FarmerSession } from '@/api/farmerApi'
import { LanguageMenu } from '@/components/LanguageMenu'
import { Logo } from '@/components/Logo'
import { FarmScene3D } from '@/components/FarmScene3D'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useT } from '@/i18n/I18nProvider'
import { PHONE_REGEX } from '@/lib/units'

/** Farmer login card: phone and password, or a one-time code by SMS when the password is forgotten. */
export function KisanLoginCard({ showBack = true }: { showBack?: boolean }) {
  const { t } = useT()
  const navigate = useNavigate()
  const [tab, setTab] = useState<'password' | 'otp'>('password')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [otp, setOtp] = useState<FarmerCode | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const phoneOk = PHONE_REGEX.test(phone)
  // Sign-up makes a farmer account only. Staff accounts are fixed and can't be created here
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [villages, setVillages] = useState<{ id: string; name: string }[]>([])
  const [su, setSu] = useState({ name: '', villageId: '', acres: '', crop: 'WHEAT' as FarmerField['crop'], cropName: '', password: '', confirm: '' })
  const mismatch = su.confirm.length > 0 && su.confirm !== su.password
  const cropOk = su.crop !== 'OTHER' || su.cropName.trim().length >= 2
  const signupOk = su.name.trim().length >= 2 && phoneOk && su.villageId && Number(su.acres) > 0 && cropOk && su.password.length >= 6 && su.confirm === su.password
  const [villageTry, setVillageTry] = useState(0)
  const [villagesErr, setVillagesErr] = useState<string | null>(null)
  useEffect(() => {
    if (mode !== 'signup' || villages.length > 0) return
    setVillagesErr(null)
    farmerApi.villages()
      .then((v) => { setVillages(v); if (!v.length) setVillagesErr(t('kisan.noVillages')) })
      .catch((err) => {
        // The backend's own message (for example "The database is not running") says more than a generic line.
        const data = (err as { response?: { data?: { error?: string } } })?.response?.data
        setVillagesErr(typeof data === 'object' && data?.error && data.error !== 'Internal server error' ? data.error : t('kisan.villagesFailed'))
      })
  }, [mode, villages.length, villageTry, t])

  async function run<T>(action: () => Promise<T>, then: (r: T) => void) {
    setError(null)
    setBusy(true)
    try {
      then(await action())
    } catch (err) {
      setError(toApiError(err).error)
    } finally {
      setBusy(false)
    }
  }

  const enter = (s: FarmerSession) => {
    saveFarmerSession(s)
    navigate(s.hasPassword ? '/kisan' : '/kisan/password', { replace: true })
  }

  const sendCode = () => run(() => farmerApi.requestOtp(phone), (r) => { setOtp(r); setCode('') })
  /** Typing the SMS code: the same for login and sign-up */
  const codeStep = otp && (
    <>
      <p className="text-sm text-muted-foreground">{t('kisan.otpSent', { phone })}</p>
      {otp.demoCode && (
        <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          {t('kisan.demoCode')} <span className="font-mono text-lg font-semibold tracking-[0.3em]">{otp.demoCode}</span>
          {otp.textHi && <p className="mt-1 font-deva text-xs leading-relaxed">{otp.textHi}</p>}
          {otp.smsError && <p className="mt-2 text-xs text-amber-800">{t('kisan.smsFailed', { reason: otp.smsError })}</p>}
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="k-code">{t('kisan.code')}</Label>
        <Input id="k-code" inputMode="numeric" autoComplete="one-time-code" maxLength={4} className="h-12 text-center font-mono text-2xl tracking-[0.5em]"
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
      </div>
    </>
  )
  const resend = <button type="button" className="w-full text-sm text-primary underline-offset-4 hover:underline" disabled={busy} onClick={sendCode}>{t('kisan.resend')}</button>

  return (
    <div className="land-card w-full rounded-3xl border border-white/80 bg-[rgb(255_254_250/0.93)] p-6 shadow-[0_30px_80px_-20px_rgba(29,58,36,0.45)] sm:p-8" style={{ '--d': '220ms' } as React.CSSProperties}>
      <span className="grid size-12 place-items-center rounded-2xl bg-green-50 text-green-700"><Sprout className="size-6" /></span>
      <h1 className="mt-4 text-2xl font-semibold tracking-tight">{mode === 'login' ? t('kisan.loginTitle') : t('kisan.signupTitle')}</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">{mode === 'login' ? t('kisan.loginSub') : t('kisan.signupSub')}</p>

      <div className="mt-6 space-y-1.5">
        <Label htmlFor="k-phone">{t('kisan.phone')}</Label>
        <Input id="k-phone" inputMode="numeric" autoComplete="tel" maxLength={10} className="h-12 text-lg tracking-wide"
          placeholder="98XXXXXXXX" value={phone} onChange={(e) => { setPhone(e.target.value.replace(/\D/g, '')); setOtp(null) }} />
      </div>

      {mode === 'login' ? (
        <>
        <Tabs value={tab} onValueChange={(v) => { setTab(v as typeof tab); setError(null) }} className="mt-5">
          <TabsList className="grid h-11 w-full grid-cols-2">
            <TabsTrigger value="password"><KeyRound className="size-4" /> {t('kisan.withPassword')}</TabsTrigger>
            <TabsTrigger value="otp"><MessageSquareText className="size-4" /> {t('kisan.withOtp')}</TabsTrigger>
          </TabsList>

          <TabsContent value="password" className="mt-4 space-y-4">
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => farmerApi.loginWithPassword(phone, password), enter) }}>
              <div className="space-y-1.5">
                <Label htmlFor="k-pass">{t('kisan.password')}</Label>
                <PasswordInput id="k-pass" autoComplete="current-password" className="h-12" value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              <Button type="submit" className="h-12 w-full text-base" disabled={busy || !phoneOk || !password}>
                {busy && <Loader2 className="animate-spin" />} {t('kisan.login')}
              </Button>
              <button type="button" className="w-full text-sm text-primary underline-offset-4 hover:underline" onClick={() => setTab('otp')}>{t('kisan.forgot')}</button>
            </form>
          </TabsContent>

          <TabsContent value="otp" className="mt-4 space-y-4">
            {!otp ? (
              <Button className="h-12 w-full text-base" disabled={busy || !phoneOk} onClick={sendCode}>
                {busy && <Loader2 className="animate-spin" />} {t('kisan.sendOtp')}
              </Button>
            ) : (
              <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => farmerApi.loginWithOtp(phone, code), enter) }}>
                {codeStep}
                <Button type="submit" className="h-12 w-full text-base" disabled={busy || code.length !== 4}>
                  {busy && <Loader2 className="animate-spin" />} {t('kisan.verify')}
                </Button>
                {resend}
              </form>
            )}
          </TabsContent>
        </Tabs>
          <button type="button" className="mt-5 w-full rounded-xl border border-green-200 bg-green-50 py-3 text-sm font-medium text-green-900 transition-colors hover:bg-green-100"
            onClick={() => { setMode('signup'); setError(null); setOtp(null); setCode('') }}>{t('kisan.newFarmer')}</button>
        </>
      ) : (
        <form className="mt-4 space-y-4" noValidate onSubmit={(e) => {
          e.preventDefault()
          // The phone is checked first: send a code, then create the account with it
          if (!otp) return void sendCode()
          run(() => farmerApi.register({ name: su.name.trim(), phone, code, villageId: su.villageId, password: su.password, acres: Number(su.acres), crop: su.crop, cropName: su.crop === 'OTHER' ? su.cropName.trim() : undefined }), enter)
        }}>
          <div className="space-y-1.5">
            <Label htmlFor="s-name">{t('kisan.name')}</Label>
            <Input id="s-name" autoComplete="name" className="h-12" value={su.name} onChange={(e) => setSu({ ...su, name: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-village">{t('kisan.village')}</Label>
            <select id="s-village" className="h-12 w-full rounded-md border border-input bg-background px-3 text-base" value={su.villageId} onChange={(e) => setSu({ ...su, villageId: e.target.value })}>
              <option value="">{t('kisan.pickVillage')}</option>
              {villages.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="s-acres">{t('kisan.landAcres')}</Label>
              <Input id="s-acres" type="number" inputMode="decimal" min="0" step="0.5" className="h-12" value={su.acres} onChange={(e) => setSu({ ...su, acres: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="s-crop">{t('kisan.crop')}</Label>
              <select id="s-crop" className="h-12 w-full rounded-md border border-input bg-background px-3 text-base" value={su.crop} onChange={(e) => setSu({ ...su, crop: e.target.value as FarmerField['crop'] })}>
                {(['WHEAT', 'SOYBEAN', 'OTHER'] as const).map((c) => <option key={c} value={c}>{t(`crop.${c}`)}</option>)}
              </select>
            </div>
          </div>
          {su.crop === 'OTHER' && (
            <div className="space-y-1.5">
              <Label htmlFor="s-crop-name">{t('kisan.cropName')}</Label>
              <Input id="s-crop-name" className="h-12" placeholder={t('kisan.cropNameHint')} value={su.cropName} onChange={(e) => setSu({ ...su, cropName: e.target.value })} />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="s-pass">{t('kisan.choosePassword')}</Label>
            <PasswordInput id="s-pass" autoComplete="new-password" className="h-12" value={su.password} onChange={(e) => setSu({ ...su, password: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-confirm">{t('kisan.confirmPassword')}</Label>
            <PasswordInput id="s-confirm" autoComplete="new-password" className="h-12" aria-invalid={mismatch} value={su.confirm} onChange={(e) => setSu({ ...su, confirm: e.target.value })} />
            {mismatch && <p className="text-sm text-destructive">{t('kisan.mismatch')}</p>}
          </div>
          {codeStep}
          <Button type="submit" className="h-12 w-full text-base" disabled={busy || !signupOk || (!!otp && code.length !== 4)}>
            {busy && <Loader2 className="animate-spin" />} {otp ? t('kisan.create') : t('kisan.sendOtp')}
          </Button>
          {otp && resend}
          <button type="button" className="w-full text-sm text-primary underline-offset-4 hover:underline" onClick={() => { setMode('login'); setError(null); setOtp(null); setCode('') }}>{t('kisan.haveAccount')}</button>
        </form>
      )}

      {error && <p className="mt-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
      {mode === 'signup' && villagesErr && (
        <div className="mt-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
          <p>{villagesErr}</p>
          <button type="button" onClick={() => setVillageTry((n) => n + 1)} className="mt-2 font-semibold underline underline-offset-2">{t('common.retry')}</button>
        </div>
      )}
      <div className="mt-6 flex items-center justify-between text-sm text-muted-foreground">
        {showBack ? <Link to="/" className="hover:text-foreground">← {t('land.back')}</Link> : <span />}
        <Link to="/login" className="hover:text-foreground">{t('kisan.staffLink')}</Link>
      </div>
    </div>
  )
}

/** Farmer login page */
export function KisanLogin() {
  const { t } = useT()
  return (
    <div className="landing relative flex min-h-dvh flex-col overflow-x-clip text-foreground">
      <FarmScene3D className="fixed inset-0 z-0" />
      <div aria-hidden className="landing-veil pointer-events-none fixed inset-0 z-0" />

      <header className="land-enter relative z-10 mx-auto flex w-full max-w-[1240px] items-center justify-between px-5 py-5 sm:px-8">
        <div className="logo-float">
          <Logo large subtitle={t('kisan.portal')} />
        </div>
        <LanguageMenu variant="outline" className="border-white/70 bg-white/85" />
      </header>

      <section className="relative z-10 mx-auto grid w-full max-w-[1240px] flex-1 items-center gap-10 px-5 pt-4 pb-12 sm:px-8 lg:grid-cols-[minmax(0,1fr)_440px] lg:gap-16">
        {/* What the farmer can do here */}
        <div className="max-w-xl">
          <h2 className="land-enter text-[38px] leading-[1.08] font-bold tracking-tight text-balance text-green-950 sm:text-[52px]" style={{ '--d': '120ms' } as React.CSSProperties}>{t('kisan.heroTitle')}</h2>
          <p className="land-enter mt-4 max-w-lg text-lg text-green-950/75" style={{ '--d': '200ms' } as React.CSSProperties}>{t('kisan.heroBody')}</p>
          <div className="mt-8 grid gap-3">
            {[
              { icon: CalendarCheck, title: t('kisan.heroBook'), sub: t('kisan.heroBookSub') },
              { icon: BadgeIndianRupee, title: t('kisan.heroPrice'), sub: t('kisan.heroPriceSub') },
              { icon: BookOpenText, title: t('kisan.heroKhata'), sub: t('kisan.heroKhataSub') },
            ].map(({ icon: Icon, title, sub }, i) => (
              <div key={title} className="land-enter flex max-w-md gap-3 rounded-2xl bg-green-950/85 p-4 text-white shadow-lg" style={{ '--d': `${280 + i * 80}ms` } as React.CSSProperties}>
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/10"><Icon className="size-5 text-green-300" /></span>
                <div><div className="text-sm font-medium">{title}</div><div className="text-xs text-green-100/70">{sub}</div></div>
              </div>
            ))}
          </div>
        </div>

        <KisanLoginCard />
      </section>
    </div>
  )
}
