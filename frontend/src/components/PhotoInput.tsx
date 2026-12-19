import { useRef, useState } from 'react'
import { format } from 'date-fns'
import { Camera, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useT } from '@/i18n/I18nProvider'
import { cn } from '@/lib/utils'

/** Shrinks a phone photo to max 900px JPEG so it uploads fast on 2G/3G. */
function shrink(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, 900 / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * scale)
      c.height = Math.round(img.height * scale)
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(img.src)
      resolve(c.toDataURL('image/jpeg', 0.7))
    }
    img.onerror = reject
    img.src = URL.createObjectURL(file)
  })
}

/** Opens the back camera on phones; shows the photo with the time it was taken. */
export function PhotoInput({ value, onChange, label, error }: { value: string | null; onChange: (v: string | null) => void; label: string; error?: string }) {
  const { t } = useT()
  const ref = useRef<HTMLInputElement>(null)
  const [takenAt, setTakenAt] = useState<Date | null>(null)
  return (
    <div>
      <input ref={ref} type="file" accept="image/*" capture="environment" className="hidden"
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) { onChange(await shrink(f)); setTakenAt(new Date()) } e.target.value = '' }} />
      {value ? (
        <div className="relative overflow-hidden rounded-xl border">
          <img src={value} alt={label} className="aspect-[4/3] w-full object-cover" />
          <span className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">{takenAt && format(takenAt, 'd MMM, h:mm a')}</span>
          <Button size="sm" variant="secondary" className="absolute top-2 right-2" onClick={() => ref.current?.click()}><RotateCcw /> {t('op.retake')}</Button>
        </div>
      ) : (
        <button type="button" onClick={() => ref.current?.click()}
          className={cn('flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed bg-card text-muted-foreground transition-colors hover:bg-muted/50', error && 'border-destructive text-destructive')}>
          <Camera className="size-8" />
          <span className="font-medium">{label}</span>
        </button>
      )}
      {error && <p className="mt-1.5 text-sm text-destructive">{error}</p>}
    </div>
  )
}
