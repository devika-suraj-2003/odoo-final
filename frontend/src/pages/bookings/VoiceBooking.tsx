import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Mic, MicOff, Sparkles } from 'lucide-react'
import { api } from '@/api/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useT } from '@/i18n/I18nProvider'
import { getRecognizer, isBrave, parseVoice, type VoiceResult } from '@/lib/voice'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

const EXAMPLES = ['शिवराम पटेल, कल सुबह 7 बजे रोटावेटर', 'प्रकाश जाट परसों शाम 4 बजे हार्वेस्टर', 'गीता बाई बारिश के बाद बुवाई']

/** Manager speaks the booking in Hindi (or types it) and the form fills itself. */
export function VoiceBooking({ onApply, autoStart = false }: { onApply: (r: VoiceResult) => void; autoStart?: boolean }) {
  const { t } = useT()
  const farmers = useQuery({ queryKey: ['farmers-all'], queryFn: () => api.farmers.list() })
  const [text, setText] = useState('')
  const [listening, setListening] = useState(false)
  const [result, setResult] = useState<VoiceResult | null>(null)
  const rec = useRef<ReturnType<typeof getRecognizer>>(null)
  const canListen = typeof window !== 'undefined' && !isBrave() && !!((window as unknown as Record<string, unknown>).SpeechRecognition || (window as unknown as Record<string, unknown>).webkitSpeechRecognition)

  const inputRef = useRef<HTMLInputElement>(null)
  // Opened from the Today card "Speak a booking": jump straight to the mic
  useEffect(() => {
    if (!autoStart) return
    inputRef.current?.scrollIntoView({ block: 'center' })
    inputRef.current?.focus()
    if (canListen) toggleMic()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart])

  const understand = (s: string) => {
    if (!s.trim()) return
    const r = parseVoice(s, farmers.data?.items ?? [])
    setResult(r)
    onApply(r)
  }

  const toggleMic = () => {
    if (listening) { rec.current?.stop(); return }
    const r = getRecognizer()
    if (!r) return
    rec.current = r
    let last = ''
    r.onText((s, final) => { last = s; setText(s); if (final) understand(s) })
    r.onEnd(() => { setListening(false); if (last && !result) understand(last) })
    r.onError((code) => {
      setListening(false)
      toast.error(t(code === 'not-allowed' || code === 'service-not-allowed' ? 'voice.errMic' : code === 'no-speech' ? 'voice.errSilent' : code === 'network' ? 'voice.errNetwork' : 'voice.errOther'))
    })
    setText('')
    setResult(null)
    setListening(true)
    r.start()
  }

  return (
    <div className="rounded-xl border border-primary/25 bg-gradient-to-br from-primary/5 to-transparent p-4">
      <div className="flex items-center gap-2 font-medium">
        <Sparkles className="size-4 text-primary" /> {t('voice.title')}
      </div>
      <p className="mt-0.5 text-sm text-muted-foreground">{t('voice.hint')}</p>
      <div className="mt-3 flex gap-2">
        <Button type="button" variant={listening ? 'destructive' : 'default'} size="icon" className={cn('shrink-0', listening && 'animate-pulse')} onClick={toggleMic} disabled={!canListen} aria-label={listening ? t('voice.stop') : t('voice.speak')} title={canListen ? undefined : t('voice.noMic')}>
          {listening ? <MicOff /> : <Mic />}
        </Button>
        <Input ref={inputRef} className="font-deva" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); understand(text) } }} placeholder={listening ? t('voice.listening') : t('voice.placeholder')} />
        <Button type="button" variant="outline" onClick={() => understand(text)}>{t('voice.fill')}</Button>
      </div>
      {!canListen && <p className="mt-1.5 text-xs text-amber-700">{isBrave() ? t('voice.brave') : t('voice.noMic')}</p>}
      {result ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {result.heard.length === 0 && <span className="text-sm text-amber-700">{t('voice.nothing')}</span>}
          {result.heard.map((h) => (
            <span key={h.key} className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">
              {t(`voice.k.${h.key}`)}{h.value && `: ${h.key === 'machine' ? t(`machine.${h.value}`) : h.value}`}
            </span>
          ))}
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {EXAMPLES.map((ex) => (
            <button key={ex} type="button" className="rounded-full border bg-background px-2.5 py-1 font-deva text-xs text-muted-foreground hover:border-primary hover:text-primary" onClick={() => { setText(ex); understand(ex) }}>
              {ex}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
