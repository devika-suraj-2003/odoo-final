import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { useEffect, useRef, useState } from 'react'
import { Award, Camera, ChevronDown, CloudRain, Crown, PhoneIncoming, Volume2, Loader2, ShieldCheck, Sprout, Tractor, UserCog, Wrench } from 'lucide-react'
import { SIGNUP_OPEN, toApiError } from '@/api/api'
import { HOME_BY_ROLE, useAuth } from '@/auth/AuthContext'
import { LanguageMenu } from '@/components/LanguageMenu'
import { useT } from '@/i18n/I18nProvider'
import { PHONE_REGEX } from '@/lib/units'
import { cn } from '@/lib/utils'
import type { Role } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Logo } from '@/components/Logo'
import { FarmScene3D } from '@/components/FarmScene3D'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

const ROLE_STYLE: Record<Role, { icon: typeof Crown; cls: string }> = {
  OWNER: { icon: Crown, cls: 'bg-amber-50 text-amber-700' },
  MANAGER: { icon: UserCog, cls: 'bg-green-50 text-green-700' },
  OPERATOR: { icon: Tractor, cls: 'bg-sky-50 text-sky-700' },
  MECHANIC: { icon: Wrench, cls: 'bg-orange-50 text-orange-700' },
}
const ROLES: Role[] = ['OWNER', 'MANAGER', 'OPERATOR', 'MECHANIC']

function FieldError({ msg }: { msg?: string }) {
  return msg ? <p className="text-sm text-destructive">{msg}</p> : null
}

export function Login() {
  const { t } = useT()
  const { login, register } = useAuth()
  const navigate = useNavigate()
  const [tab, setTab] = useState<'signin' | 'signup'>('signin')
  const [serverError, setServerError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const panelRef = useRef<HTMLElement>(null)
  const riseRef = useRef<HTMLDivElement>(null)
  const [statsOn, setStatsOn] = useState(false)

  // Drive the green panel's rise from scroll: --p goes 0 to 1 as it comes into view
  useEffect(() => {
    const el = riseRef.current
    if (!el) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.style.setProperty('--p', '1')
      setStatsOn(true)
      return
    }
    let raf = 0
    const update = () => {
      raf = 0
      const vh = window.innerHeight
      const top = el.getBoundingClientRect().top
      const p = Math.min(1, Math.max(0, (vh - top) / (vh * 0.75)))
      el.style.setProperty('--p', p.toFixed(3))
      if (p > 0.7) setStatsOn(true)
    }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update) }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  const signInSchema = z.object({
    phone: z.string().regex(PHONE_REGEX, t('login.phoneInvalid')),
    password: z.string().min(1, t('login.passwordRequired')),
  })
  const signUpSchema = z
    .object({
      name: z.string().trim().min(3, t('signup.nameInvalid')),
      phone: z.string().regex(PHONE_REGEX, t('login.phoneInvalid')),
      role: z.enum(['OWNER', 'MANAGER', 'OPERATOR', 'MECHANIC']),
      password: z.string().min(6, t('signup.passwordShort')),
      confirm: z.string(),
    })
    .refine((v) => v.password === v.confirm, { path: ['confirm'], message: t('signup.passwordMismatch') })

  const signIn = useForm<z.infer<typeof signInSchema>>({ resolver: zodResolver(signInSchema), defaultValues: { phone: '', password: '' } })
  const signUp = useForm<z.infer<typeof signUpSchema>>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { name: '', phone: '', role: 'MANAGER', password: '', confirm: '' },
  })
  const chosenRole = signUp.watch('role')

  async function run(action: () => Promise<{ role: Role }>) {
    setServerError(null)
    setBusy(true)
    try {
      const user = await action()
      navigate(HOME_BY_ROLE[user.role], { replace: true })
    } catch (err) {
      setServerError(toApiError(err).error)
    } finally {
      setBusy(false)
    }
  }

  const inErr = signIn.formState.errors
  const upErr = signUp.formState.errors

  return (
    <div className="landing relative min-h-dvh overflow-x-clip text-foreground">
      {/* Live 3D farm behind the whole page */}
      <FarmScene3D className="fixed inset-0 z-0" />
      <div aria-hidden className="landing-veil pointer-events-none fixed inset-0 z-0" />

      <header className="land-enter relative z-10 mx-auto flex w-full max-w-[1240px] items-center justify-between px-5 py-5 sm:px-8" style={{ '--d': '0ms' } as React.CSSProperties}>
        <Logo subtitle={t('app.tagline')} />
        <LanguageMenu variant="outline" className="border-white/70 bg-white/70 backdrop-blur-md" />
      </header>

      {/* Hero: headline on the left, sign-in card on the right */}
      <section className="relative z-10 mx-auto grid w-full max-w-[1240px] items-center gap-10 px-5 pt-4 pb-16 sm:px-8 lg:min-h-[calc(100dvh-84px)] lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-16 lg:pb-24">
        <div className="max-w-xl">
          <span className="land-enter inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/70 px-3 py-1.5 text-xs font-medium text-green-800 shadow-sm backdrop-blur-md" style={{ '--d': '80ms' } as React.CSSProperties}>
            <Sprout className="size-3.5" /> {t('land.eyebrow')}
          </span>
          <h1 className="land-enter mt-5 text-[40px] leading-[1.05] font-bold tracking-tight text-balance text-green-950 sm:text-[56px]" style={{ '--d': '160ms' } as React.CSSProperties}>
            {t('hero.title')}
          </h1>
          <p className="land-enter mt-5 max-w-lg text-lg leading-relaxed text-green-950/75" style={{ '--d': '240ms' } as React.CSSProperties}>{t('hero.body')}</p>
          <div className="land-enter mt-7 flex flex-wrap gap-2" style={{ '--d': '320ms' } as React.CSSProperties}>
            {[
              { icon: CloudRain, label: t('hero.pillRain') },
              { icon: ShieldCheck, label: t('hero.pillClash') },
              { icon: Volume2, label: t('hero.pillHindi') },
            ].map(({ icon: Icon, label }) => (
              <span key={label} className="inline-flex items-center gap-1.5 rounded-full bg-green-950/80 px-3 py-1.5 text-xs font-medium text-white shadow-sm backdrop-blur">
                <Icon className="size-3.5 text-green-300" /> {label}
              </span>
            ))}
          </div>
          <button
            type="button"
            onClick={() => panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="land-enter group mt-10 hidden items-center gap-2 text-sm font-medium text-green-900 lg:inline-flex"
            style={{ '--d': '400ms' } as React.CSSProperties}
          >
            <span className="grid size-9 place-items-center rounded-full border border-green-900/20 bg-white/70 backdrop-blur transition-transform group-hover:translate-y-0.5">
              <ChevronDown className="size-4 animate-bounce" />
            </span>
            {t('land.see')}
          </button>
        </div>

        {/* Sign-in card */}
        <div className="land-card w-full rounded-3xl border border-white/80 bg-white/80 p-6 shadow-[0_30px_80px_-20px_rgba(29,58,36,0.45)] backdrop-blur-xl sm:p-8" style={{ '--d': '220ms' } as React.CSSProperties}>
          <h2 className="text-2xl font-semibold tracking-tight">{tab === 'signin' ? t('login.welcome') : t('signup.title')}</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {tab === 'signin' ? t('login.subtitle') : t('signup.subtitle')}
          </p>

              <Tabs value={tab} onValueChange={(v) => { setTab(v as typeof tab); setServerError(null) }} className="mt-6">
                {/* The real API has no public sign-up: staff add users */}
                {SIGNUP_OPEN && (
                  <TabsList className="grid h-11 w-full grid-cols-2">
                    <TabsTrigger value="signin">{t('login.submit')}</TabsTrigger>
                    <TabsTrigger value="signup">{t('signup.submit')}</TabsTrigger>
                  </TabsList>
                )}

                <TabsContent value="signin" className="mt-5">
                  <form onSubmit={signIn.handleSubmit((v) => run(() => login(v.phone, v.password)))} className="space-y-4" noValidate>
                    <div className="space-y-1.5">
                      <Label htmlFor="in-phone">{t('login.phone')}</Label>
                      <Input id="in-phone" className="h-10" inputMode="numeric" maxLength={10} autoComplete="tel" placeholder="98XXXXXXXX" aria-invalid={!!inErr.phone} {...signIn.register('phone')} />
                      <FieldError msg={inErr.phone?.message} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="in-pass">{t('login.password')}</Label>
                      <Input id="in-pass" className="h-10" type="password" autoComplete="current-password" aria-invalid={!!inErr.password} {...signIn.register('password')} />
                      <FieldError msg={inErr.password?.message} />
                    </div>
                    {serverError && <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{serverError}</p>}
                    <Button type="submit" className="h-10 w-full" disabled={busy}>
                      {busy && <Loader2 className="animate-spin" />} {t('login.submit')}
                    </Button>
                  </form>

                  {/* Farmers have their own app and login */}
                  <Link to="/kisan/login" className="mt-4 flex items-center gap-3 rounded-xl border border-green-200 bg-green-50 p-3.5 text-sm text-green-900 transition-colors hover:bg-green-100">
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white text-green-700"><Sprout className="size-5" /></span>
                    <span className="flex-1"><span className="block font-semibold">{t('kisan.iAmFarmer')}</span><span className="text-xs text-green-800/80">{t('kisan.iAmFarmerSub')}</span></span>
                  </Link>

                </TabsContent>

                <TabsContent value="signup" className="mt-5">
                  <form onSubmit={signUp.handleSubmit((v) => run(() => register({ name: v.name, phone: v.phone, role: v.role, password: v.password })))} className="space-y-4" noValidate>
                    <div className="space-y-1.5">
                      <Label htmlFor="up-name">{t('signup.name')}</Label>
                      <Input id="up-name" className="h-10" autoComplete="name" aria-invalid={!!upErr.name} {...signUp.register('name')} />
                      <FieldError msg={upErr.name?.message} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="up-phone">{t('login.phone')}</Label>
                      <Input id="up-phone" className="h-10" inputMode="numeric" maxLength={10} autoComplete="tel" aria-invalid={!!upErr.phone} {...signUp.register('phone')} />
                      <FieldError msg={upErr.phone?.message} />
                    </div>
                    <div className="space-y-1.5">
                      <Label>{t('signup.role')}</Label>
                      <div className="grid grid-cols-4 gap-2">
                        {ROLES.map((r) => {
                          const { icon: Icon, cls } = ROLE_STYLE[r]
                          const active = chosenRole === r
                          return (
                            <button
                              key={r}
                              type="button"
                              onClick={() => signUp.setValue('role', r, { shouldValidate: true })}
                              aria-pressed={active}
                              className={cn('flex flex-col items-center gap-1.5 rounded-lg border p-2.5 text-xs transition-colors', active ? 'border-primary bg-accent/50 font-medium' : 'hover:bg-muted')}
                            >
                              <span className={cn('grid size-8 place-items-center rounded-lg', cls)}><Icon className="size-4" /></span>
                              {t(`role.${r}`)}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="up-pass">{t('login.password')}</Label>
                        <Input id="up-pass" className="h-10" type="password" autoComplete="new-password" aria-invalid={!!upErr.password} {...signUp.register('password')} />
                        <FieldError msg={upErr.password?.message} />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="up-confirm">{t('signup.confirm')}</Label>
                        <Input id="up-confirm" className="h-10" type="password" autoComplete="new-password" aria-invalid={!!upErr.confirm} {...signUp.register('confirm')} />
                        <FieldError msg={upErr.confirm?.message} />
                      </div>
                    </div>
                    {serverError && <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{serverError}</p>}
                    <Button type="submit" className="h-10 w-full" disabled={busy}>
                      {busy && <Loader2 className="animate-spin" />} {t('signup.submit')}
                    </Button>
                  </form>
                </TabsContent>
              </Tabs>
        </div>
      </section>

      {/* The green panel rises and settles into place as it scrolls in */}
      <section ref={panelRef} className="relative z-10 px-3 pb-10 sm:px-6 lg:pb-16">
        <div ref={riseRef} className="rise-panel brand-panel mx-auto max-w-[1240px] overflow-hidden text-white">
          <div aria-hidden className="rise-glow pointer-events-none absolute inset-0" />
          <div className="relative grid gap-10 p-7 sm:p-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14 lg:p-14">
            <div className="rise-item flex flex-col" style={{ '--i': 0 } as React.CSSProperties}>
              <span className="text-xs font-semibold tracking-wide text-mint/70 uppercase">{t('land.kicker')}</span>
              <h2 className="mt-3 text-[30px] leading-tight font-semibold tracking-tight text-balance sm:text-[38px]">{t('land.panelTitle')}</h2>
              <p className="mt-4 text-green-100/75">{t('land.panelBody')}</p>

              {/* What the farmer actually receives */}
              <div className="mt-8 flex items-end gap-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10 text-[10px] text-green-100">SMS</span>
                <div className="max-w-sm rounded-2xl rounded-bl-sm bg-white px-4 py-3 text-sm text-slate-800 shadow-lg">
                  <div className="font-deva">नमस्ते शिवराम जी, आपका रोटावेटर कल सुबह 6 बजे सांवेर पहुँचेगा। टोकन #14</div>
                  <div className="mt-1 text-right text-[10px] text-slate-400">Dharti · 06:02</div>
                </div>
              </div>

              <div className="mt-auto grid grid-cols-3 divide-x divide-white/10 rounded-2xl border border-white/10 bg-white/5 pt-0 max-lg:mt-8 lg:mt-10">
                {[
                  { v: 1200, l: t('hero.farmers') },
                  { v: 40, l: t('hero.villages') },
                  { v: 17, l: t('hero.machines') },
                ].map((x) => (
                  <div key={x.l} className="px-4 py-4 sm:px-5">
                    <div className="text-2xl font-semibold tabular-nums"><CountUp to={x.v} start={statsOn} /></div>
                    <div className="text-xs text-green-100/70">{x.l}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid content-start gap-3 sm:grid-cols-2">
              {[
                { icon: PhoneIncoming, cls: 'text-green-300', title: t('uf.missed'), sub: t('uf.missedSub') },
                { icon: CloudRain, cls: 'text-sky-300', title: t('uf.rain'), sub: t('uf.rainSub') },
                { icon: ShieldCheck, cls: 'text-emerald-300', title: t('uf.clash'), sub: t('uf.clashSub') },
                { icon: Camera, cls: 'text-amber-300', title: t('uf.proof'), sub: t('uf.proofSub') },
                { icon: Volume2, cls: 'text-lime-300', title: t('uf.listen'), sub: t('uf.listenSub') },
                { icon: Award, cls: 'text-orange-300', title: t('uf.stubble'), sub: t('uf.stubbleSub') },
              ].map(({ icon: Icon, cls, title, sub }, i) => (
                <div key={title} className="rise-item feature-card rounded-2xl border border-white/10 bg-white/[0.05] p-5" style={{ '--i': i + 1 } as React.CSSProperties}>
                  <span className="grid size-10 place-items-center rounded-xl bg-white/[0.08]"><Icon className={cn('size-5', cls)} /></span>
                  <div className="mt-4 font-medium text-white">{title}</div>
                  <div className="mt-1 text-sm leading-snug text-green-100/65">{sub}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <footer className="relative z-10 mx-auto max-w-[1240px] px-5 pb-8 text-center text-xs text-green-950/60 sm:px-8">{t('land.footer')}</footer>
    </div>
  )
}

/** Counts up once when `start` turns true */
function CountUp({ to, start }: { to: number; start: boolean }) {
  const [v, setV] = useState(0)
  useEffect(() => {
    if (!start) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setV(to); return }
    let raf = 0
    const t0 = performance.now()
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 1400)
      setV(Math.round(to * (1 - Math.pow(1 - k, 3))))
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [start, to])
  return <>{v.toLocaleString('en-IN')}</>
}
