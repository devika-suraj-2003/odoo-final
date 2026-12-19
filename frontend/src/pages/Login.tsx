import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { useState } from 'react'
import { Award, Camera, CloudRain, Crown, PhoneIncoming, Volume2, Loader2, ShieldCheck, Sprout, Tractor, UserCog, Wrench } from 'lucide-react'
import { demoAccounts, live, SIGNUP_OPEN, toApiError, USE_MOCK } from '@/api/api'
import { HOME_BY_ROLE, useAuth } from '@/auth/AuthContext'
import { LanguageMenu } from '@/components/LanguageMenu'
import { useT } from '@/i18n/I18nProvider'
import { PHONE_REGEX } from '@/lib/units'
import { cn } from '@/lib/utils'
import type { Role } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Logo } from '@/components/Logo'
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
    <div className="app-bg grid min-h-dvh lg:grid-cols-[1fr_1fr]">
      {/* Left: brand panel */}
      <section className="brand-panel relative hidden flex-col justify-between gap-8 overflow-hidden p-12 text-white lg:flex">
        <Logo light subtitle={t('app.tagline')} />

        <div className="max-w-xl">
          <h1 className="text-[32px] leading-tight font-semibold tracking-tight text-balance">{t('hero.title')}</h1>
          <p className="mt-3 text-green-100/75">{t('hero.body')}</p>

          <div className="mt-8 grid grid-cols-2 gap-3">
            {[
              { icon: PhoneIncoming, cls: 'text-green-300', title: t('uf.missed'), sub: t('uf.missedSub') },
              { icon: CloudRain, cls: 'text-sky-300', title: t('uf.rain'), sub: t('uf.rainSub') },
              { icon: ShieldCheck, cls: 'text-emerald-300', title: t('uf.clash'), sub: t('uf.clashSub') },
              { icon: Camera, cls: 'text-amber-300', title: t('uf.proof'), sub: t('uf.proofSub') },
              { icon: Volume2, cls: 'text-lime-300', title: t('uf.listen'), sub: t('uf.listenSub') },
              { icon: Award, cls: 'text-orange-300', title: t('uf.stubble'), sub: t('uf.stubbleSub') },
            ].map(({ icon: Icon, cls, title, sub }) => (
              <div key={title} className="rounded-lg border border-white/10 bg-white/[0.04] p-3.5">
                <Icon className={cn('size-4', cls)} />
                <div className="mt-2 text-sm font-medium text-white">{title}</div>
                <div className="mt-0.5 text-xs leading-snug text-green-100/65">{sub}</div>
              </div>
            ))}
          </div>

          {/* What the farmer actually receives */}
          <div className="mt-6 flex items-end gap-2.5">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-white/10 text-[10px] text-green-100">SMS</span>
            <div className="max-w-sm rounded-2xl rounded-bl-sm bg-white px-3.5 py-2.5 text-sm text-slate-800 shadow-sm">
              <div className="font-deva">राम राम शिवराम जी, आपका रोटावेटर कल सुबह 6 बजे सांवेर पहुँचेगा। टोकन #14</div>
              <div className="mt-1 text-right text-[10px] text-slate-400">Dharti · 06:02</div>
            </div>
          </div>
        </div>

        <div className="grid max-w-xl grid-cols-3 divide-x divide-white/10 rounded-xl border border-white/10 bg-white/5">
          {[
            { v: '1,200', l: t('hero.farmers') },
            { v: '40', l: t('hero.villages') },
            { v: '17', l: t('hero.machines') },
          ].map((x) => (
            <div key={x.l} className="px-5 py-4">
              <div className="text-xl font-semibold tabular-nums">{x.v}</div>
              <div className="text-xs text-green-100/70">{x.l}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Right: forms */}
      <section className="flex flex-col p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <div className="lg:hidden">
            <Logo />
          </div>
          <LanguageMenu variant="outline" className="ml-auto" />
        </div>

        <div className="mx-auto my-auto w-full max-w-[400px] py-8">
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
                  <Input id="in-phone" className="h-10" inputMode="numeric" maxLength={10} autoComplete="tel" placeholder="9000000002" aria-invalid={!!inErr.phone} {...signIn.register('phone')} />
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

              <div className="mt-8">
                <div className="mb-3 flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="h-px flex-1 bg-border" /> {t('login.demo')} <span className="h-px flex-1 bg-border" />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {demoAccounts.map((u) => {
                    const { icon: Icon, cls } = ROLE_STYLE[u.role]
                    return (
                      <button
                        key={u.id}
                        type="button"
                        disabled={busy}
                        onClick={() => run(() => login(u.phone, 'demo123'))}
                        className="flex items-center gap-3 rounded-lg border bg-card p-3 text-left transition-colors hover:border-primary/40 hover:bg-accent/40 disabled:opacity-60"
                      >
                        <span className={cn('grid size-9 place-items-center rounded-lg', cls)}>
                          <Icon className="size-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-medium">{t(`role.${u.role}`)}</span>
                          <span className="block truncate text-xs text-muted-foreground">{u.name}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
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
          {USE_MOCK && <p className="mt-6 text-center text-xs text-muted-foreground">{live('auth') ? 'Live login and farmers · other screens on demo data' : 'Running on mock data'}</p>}
        </div>
      </section>
    </div>
  )
}
