import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BadgeIndianRupee, BookOpenText, CalendarCheck, KeyRound, Loader2, MessageSquareText, Sprout } from 'lucide-react'
import { toApiError } from '@/api/api'
import { farmerApi, saveFarmerSession, type FarmerSession } from '@/api/farmerApi'
import { LanguageMenu } from '@/components/LanguageMenu'
import { Logo } from '@/components/Logo'
import { FarmScene3D } from '@/components/FarmScene3D'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useT } from '@/i18n/I18nProvider'
import { PHONE_REGEX } from '@/lib/units'

/** Farmer login: phone and password, or a one-time code by SMS when the password is forgotten. */
export function KisanLogin() {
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
    <div className="landing relative flex min-h-dvh flex-col overflow-x-clip text-foreground">
      <FarmScene3D className="fixed inset-0 z-0" />
      <div aria-hidden className="landing-veil pointer-events-none fixed inset-0 z-0" />

      <header className="land-enter relative z-10 mx-auto flex w-full max-w-[1240px] items-center justify-between px-5 py-5 sm:px-8">
        <Logo subtitle={t('kisan.portal')} />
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

        <div className="land-card w-full rounded-3xl border border-white/80 bg-white/80 p-6 shadow-[0_30px_80px_-20px_rgba(29,58,36,0.45)] backdrop-blur-xl sm:p-8" style={{ '--d': '220ms' } as React.CSSProperties}>
          <span className="grid size-12 place-items-center rounded-2xl bg-green-50 text-green-700"><Sprout className="size-6" /></span>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight">{t('kisan.loginTitle')}</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">{t('kisan.loginSub')}</p>

          <div className="mt-6 space-y-1.5">
            <Label htmlFor="k-phone">{t('kisan.phone')}</Label>
            <Input id="k-phone" inputMode="numeric" autoComplete="tel" maxLength={10} className="h-12 text-lg tracking-wide"
              placeholder="98XXXXXXXX" value={phone} onChange={(e) => { setPhone(e.target.value.replace(/\D/g, '')); setOtp(null) }} />
          </div>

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

          {error && <p className="mt-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
          <Link to="/login" className="mt-6 block text-center text-sm text-muted-foreground hover:text-foreground">{t('kisan.staffLink')}</Link>
        </div>
      </section>
    </div>
  )
}
