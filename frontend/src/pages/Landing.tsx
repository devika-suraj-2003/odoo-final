import { useEffect, useRef, useState } from 'react'
import { Award, Camera, ChevronDown, CloudRain, PhoneIncoming, ShieldCheck, Sprout, Volume2 } from 'lucide-react'
import { LanguageMenu } from '@/components/LanguageMenu'
import { Logo } from '@/components/Logo'
import { FarmScene3D } from '@/components/FarmScene3D'
import { useT } from '@/i18n/I18nProvider'
import { cn } from '@/lib/utils'
import { KisanLoginCard } from '@/pages/kisan/KisanLogin'

/** First page everyone sees: the live 3D farm, how Dharti works, and a choice of farmer or office sign-in */
export function Landing() {
  const { t } = useT()
  const panelRef = useRef<HTMLElement>(null)
  const riseRef = useRef<HTMLDivElement>(null)
  const [statsOn, setStatsOn] = useState(false)

  // Drive the green panel's rise from scroll: --p goes 0 to 1 as it comes into view
  useEffect(() => {
    const el = riseRef.current
    if (!el) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el.style.setProperty('--p', '1')
      el.classList.add('is-in')
      setStatsOn(true)
      return
    }
    let raf = 0
    let lastP = ''
    const update = () => {
      raf = 0
      const vh = window.innerHeight
      const top = el.getBoundingClientRect().top
      const p = Math.min(1, Math.max(0, (vh - top) / (vh * 0.75)))
      // Only touch the style when the value moves, so scrolling the top of the page costs nothing here
      const next = p.toFixed(3)
      if (next !== lastP) { el.style.setProperty('--p', next); lastP = next }
      if (p > 0.45) el.classList.add('is-in')
      if (p > 0.7) setStatsOn(true)
      // Out of sight (below or above): reset instantly, so the pop-in plays again next time
      const r = el.getBoundingClientRect()
      if ((r.top > vh || r.bottom < 0) && el.classList.contains('is-in')) {
        el.classList.add('pop-reset')
        el.classList.remove('is-in')
        void el.offsetHeight
        el.classList.remove('pop-reset')
        setStatsOn(false)
      }
    }
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update) }
    raf = requestAnimationFrame(() => { raf = requestAnimationFrame(update) })
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  return (
    <div className="landing relative min-h-dvh overflow-x-clip text-foreground">
      {/* Live 3D farm behind the whole page */}
      <FarmScene3D className="fixed inset-0 z-0" />
      <div aria-hidden className="landing-veil pointer-events-none fixed inset-0 z-0" />

      <header className="land-enter relative z-10 mx-auto flex w-full max-w-[1240px] items-center justify-between px-5 py-5 sm:px-8" style={{ '--d': '0ms' } as React.CSSProperties}>
        <div className="logo-float">
          <Logo large subtitle={t('app.tagline')} />
        </div>
        <LanguageMenu variant="outline" className="border-white/70 bg-white/85" />
      </header>

      {/* Hero: headline on the left, sign-in card on the right */}
      <section className="relative z-10 mx-auto grid w-full max-w-[1240px] items-center gap-10 px-5 pt-4 pb-16 sm:px-8 lg:min-h-[calc(100dvh-84px)] lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-16 lg:pb-24">
        <div className="max-w-xl">
          <span className="land-enter inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/85 px-3 py-1.5 text-xs font-medium text-green-800 shadow-sm" style={{ '--d': '80ms' } as React.CSSProperties}>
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
              <span key={label} className="inline-flex items-center gap-1.5 rounded-full bg-green-950/85 px-3 py-1.5 text-xs font-medium text-white shadow-sm">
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
            <span className="grid size-9 place-items-center rounded-full border border-green-900/20 bg-white/85 transition-transform group-hover:translate-y-0.5">
              <ChevronDown className="size-4 animate-bounce" />
            </span>
            {t('land.see')}
          </button>
        </div>

        {/* Farmers sign in right here; office staff use the link inside the card */}
        <KisanLoginCard showBack={false} />
      </section>

      {/* The green panel rises and settles into place as it scrolls in */}
      <section ref={panelRef} className="relative z-10 px-3 pb-10 sm:px-6 lg:pb-16">
        <div ref={riseRef} className="rise-panel brand-panel mx-auto max-w-[1240px] overflow-hidden text-white">
          <div aria-hidden className="rise-glow pointer-events-none absolute inset-0" />
          <div className="relative grid gap-10 p-7 sm:p-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14 lg:p-14">
            <div className="flex flex-col">
              <span style={{ '--i': 0 } as React.CSSProperties} className="pop pop-left text-xs font-semibold tracking-wide text-mint/70 uppercase">{t('land.kicker')}</span>
              <h2 style={{ '--i': 1 } as React.CSSProperties} className="pop pop-left mt-3 text-[30px] leading-tight font-semibold tracking-tight text-balance sm:text-[38px]">{t('land.panelTitle')}</h2>
              <p style={{ '--i': 2 } as React.CSSProperties} className="pop pop-left mt-4 text-green-100/75">{t('land.panelBody')}</p>

              {/* What the farmer actually receives */}
              <div style={{ '--i': 4 } as React.CSSProperties} className="pop pop-bubble mt-8 flex items-end gap-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10 text-[10px] text-green-100">SMS</span>
                <div className="max-w-sm rounded-2xl rounded-bl-sm bg-white px-4 py-3 text-sm text-slate-800 shadow-lg">
                  <div className="font-deva">नमस्ते शिवराम जी, आपका रोटावेटर कल सुबह 6 बजे सांवेर पहुँचेगा। टोकन #14</div>
                  <div className="mt-1 text-right text-[10px] text-slate-400">Dharti · 06:02</div>
                </div>
              </div>

              <div style={{ '--i': 6 } as React.CSSProperties} className="pop pop-up mt-auto grid grid-cols-3 divide-x divide-white/10 rounded-2xl border border-white/10 bg-white/5 pt-0 max-lg:mt-8 lg:mt-10">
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
                <div key={title} className="pop pop-flip feature-card rounded-2xl border border-white/10 bg-white/[0.05] p-5" style={{ '--i': 1 + i * 0.9 } as React.CSSProperties}>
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
    if (!start) { setV(0); return }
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
