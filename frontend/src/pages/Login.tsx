import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { useState } from 'react'
import { ArrowLeft, CloudRain, Volume2, Loader2, ShieldCheck, Sprout } from 'lucide-react'
import { toApiError } from '@/api/api'
import { HOME_BY_ROLE, useAuth } from '@/auth/AuthContext'
import { LanguageMenu } from '@/components/LanguageMenu'
import { useT } from '@/i18n/I18nProvider'
import { PHONE_REGEX } from '@/lib/units'
import type { Role } from '@/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Logo } from '@/components/Logo'
import { FarmScene3D } from '@/components/FarmScene3D'
import { Label } from '@/components/ui/label'


function FieldError({ msg }: { msg?: string }) {
  return msg ? <p className="text-sm text-destructive">{msg}</p> : null
}

export function Login() {
  const { t } = useT()
  const { login } = useAuth()
  const navigate = useNavigate()
  const [serverError, setServerError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const signInSchema = z.object({
    phone: z.string().regex(PHONE_REGEX, t('login.phoneInvalid')),
    password: z.string().min(1, t('login.passwordRequired')),
  })
  const signIn = useForm<z.infer<typeof signInSchema>>({ resolver: zodResolver(signInSchema), defaultValues: { phone: '', password: '' } })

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

  return (
    <div className="landing relative min-h-dvh overflow-x-clip text-foreground">
      {/* Live 3D farm behind the whole page */}
      <FarmScene3D className="fixed inset-0 z-0" />
      <div aria-hidden className="landing-veil pointer-events-none fixed inset-0 z-0" />

      <header className="land-enter relative z-10 mx-auto flex w-full max-w-[1240px] items-center justify-between px-5 py-5 sm:px-8" style={{ '--d': '0ms' } as React.CSSProperties}>
        <div className="rounded-2xl border border-white/80 bg-white/85 py-2 pr-4 pl-2 shadow-[0_10px_30px_-12px_rgba(29,58,36,0.35)] backdrop-blur-md">
          <Logo large subtitle={t('app.tagline')} />
        </div>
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
          <Link
            to="/"
            className="land-enter group mt-10 hidden items-center gap-2 text-sm font-medium text-green-900 lg:inline-flex"
            style={{ '--d': '400ms' } as React.CSSProperties}
          >
            <span className="grid size-9 place-items-center rounded-full border border-green-900/20 bg-white/70 backdrop-blur transition-transform group-hover:-translate-x-0.5">
              <ArrowLeft className="size-4" />
            </span>
            {t('land.back')}
          </Link>
        </div>

        {/* Sign-in card */}
        <div className="land-card w-full rounded-3xl border border-white/80 bg-white/80 p-6 shadow-[0_30px_80px_-20px_rgba(29,58,36,0.45)] backdrop-blur-xl sm:p-8" style={{ '--d': '220ms' } as React.CSSProperties}>
          <h2 className="text-2xl font-semibold tracking-tight">{t('login.welcome')}</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {t('login.subtitle')}
          </p>

              <div className="mt-6">

                <div>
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

                </div>

                  </div>
        </div>
      </section>

      <footer className="relative z-10 mx-auto max-w-[1240px] px-5 pb-8 text-center text-xs text-green-950/60 sm:px-8">{t('land.footer')}</footer>
    </div>
  )
}
