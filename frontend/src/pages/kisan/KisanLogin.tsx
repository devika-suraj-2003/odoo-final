import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BadgeIndianRupee, BookOpenText, CalendarCheck, KeyRound, Loader2, MessageSquareText, Sprout } from 'lucide-react'
import { toApiError } from '@/api/api'
import { farmerApi, saveFarmerSession, type FarmerField, type FarmerSession } from '@/api/farmerApi'
import { LanguageMenu } from '@/components/LanguageMenu'
import { Logo } from '@/components/Logo'
import { FarmScene3D } from '@/components/FarmScene3D'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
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
  const [otp, setOtp] = useState<{ sent: boolean; demoCode?: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const phoneOk = PHONE_REGEX.test(phone)
  // Sign-up makes a farmer account only. Staff accounts are fixed and can't be created here
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [villages, setVillages] = useState<{ id: string; name: string }[]>([])
  const [su, setSu] = useState({ name: '', villageId: '', acres: '', crop: 'WHEAT' as FarmerField['crop'], password: '' })
  const signupOk = su.name.trim().length >= 2 && phoneOk && su.villageId && Number(su.acres) > 0 && su.password.length >= 6
  useEffect(() => {
    if (mode === 'signup' && villages.length === 0) farmerApi.villages().then(setVillages).catch(() => setError(t('kisan.villagesFailed')))
  }, [mode, villages.length, t])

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

  return (
    <div className="land-card w-full rounded-3xl border border-white/80 bg-white/80 p-6 shadow-[0_30px_80px_-20px_rgba(29,58,36,0.45)] backdrop-blur-xl sm:p-8" style={{ '--d': '220ms' } as React.CSSProperties}>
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
                <Input id="k-pass" type="password" autoComplete="current-password" className="h-12" value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              <Button type="submit" className="h-12 w-full text-base" disabled={busy || !phoneOk || !password}>
                {busy && <Loader2 className="animate-spin" />} {t('kisan.login')}
              </Button>
              <button type="button" className="w-full text-sm text-primary underline-offset-4 hover:underline" onClick={() => setTab('otp')}>{t('kisan.forgot')}</button>
            </form>
          </TabsContent>

          <TabsContent value="otp" className="mt-4 space-y-4">
            {!otp ? (
              <Button className="h-12 w-full text-base" disabled={busy || !phoneOk} onClick={() => run(() => farmerApi.requestOtp(phone), setOtp)}>
                {busy && <Loader2 className="animate-spin" />} {t('kisan.sendOtp')}
              </Button>
            ) : (
              <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => farmerApi.loginWithOtp(phone, code), enter) }}>
                <p className="text-sm text-muted-foreground">{t('kisan.otpSent', { phone })}</p>
                {otp.demoCode && (
                  <div className="rounded-lg border border-dashed border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                    {t('kisan.demoCode')} <span className="font-mono text-lg font-semibold tracking-[0.3em]">{otp.demoCode}</span>
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="k-code">{t('kisan.code')}</Label>
                  <Input id="k-code" inputMode="numeric" autoComplete="one-time-code" maxLength={4} className="h-12 text-center font-mono text-2xl tracking-[0.5em]"
                    value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
                </div>
                <Button type="submit" className="h-12 w-full text-base" disabled={busy || code.length !== 4}>
                  {busy && <Loader2 className="animate-spin" />} {t('kisan.verify')}
                </Button>
                <button type="button" className="w-full text-sm text-primary underline-offset-4 hover:underline" disabled={busy}
                  onClick={() => run(() => farmerApi.requestOtp(phone), (r) => { setOtp(r); setCode('') })}>{t('kisan.resend')}</button>
              </form>
            )}
          </TabsContent>
        </Tabs>
          <button type="button" className="mt-5 w-full rounded-xl border border-green-200 bg-green-50 py-3 text-sm font-medium text-green-900 transition-colors hover:bg-green-100"
            onClick={() => { setMode('signup'); setError(null) }}>{t('kisan.newFarmer')}</button>
        </>
      ) : (
        <form className="mt-4 space-y-4" noValidate onSubmit={(e) => {
          e.preventDefault()
          run(() => farmerApi.register({ name: su.name.trim(), phone, villageId: su.villageId, password: su.password, acres: Number(su.acres), crop: su.crop }), enter)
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
              <Label htmlFor="s-acres">{t('kisan.acres')}</Label>
              <Input id="s-acres" type="number" inputMode="decimal" min="0" step="0.5" className="h-12" value={su.acres} onChange={(e) => setSu({ ...su, acres: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="s-crop">{t('kisan.crop')}</Label>
              <select id="s-crop" className="h-12 w-full rounded-md border border-input bg-background px-3 text-base" value={su.crop} onChange={(e) => setSu({ ...su, crop: e.target.value as FarmerField['crop'] })}>
                {(['WHEAT', 'SOYBEAN', 'OTHER'] as const).map((c) => <option key={c} value={c}>{t(`crop.${c}`)}</option>)}
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="s-pass">{t('kisan.newPassword')}</Label>
            <Input id="s-pass" type="password" autoComplete="new-password" className="h-12" value={su.password} onChange={(e) => setSu({ ...su, password: e.target.value })} />
          </div>
          <Button type="submit" className="h-12 w-full text-base" disabled={busy || !signupOk}>
            {busy && <Loader2 className="animate-spin" />} {t('kisan.create')}
          </Button>
          <button type="button" className="w-full text-sm text-primary underline-offset-4 hover:underline" onClick={() => { setMode('login'); setError(null) }}>{t('kisan.haveAccount')}</button>
        </form>
      )}

      {error && <p className="mt-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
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
        <div className="rounded-2xl border border-white/80 bg-white/85 py-2 pr-4 pl-2 shadow-[0_10px_30px_-12px_rgba(29,58,36,0.35)] backdrop-blur-md">
          <Logo large subtitle={t('kisan.portal')} />
        </div>
        <LanguageMenu variant="outline" className="border-white/70 bg-white/70 backdrop-blur-md" />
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
              <div key={title} className="land-enter flex max-w-md gap-3 rounded-2xl bg-green-950/80 p-4 text-white shadow-lg backdrop-blur" style={{ '--d': `${280 + i * 80}ms` } as React.CSSProperties}>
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
