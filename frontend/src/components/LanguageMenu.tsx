import { Check, Languages } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useT } from '@/i18n/I18nProvider'
import { LANGUAGES, langInfo } from '@/i18n/languages'
import { cn } from '@/lib/utils'

/** Language picker used on every screen: English, Hindi and four regional languages. */
export function LanguageMenu({ variant = 'ghost', className }: { variant?: 'ghost' | 'outline'; className?: string }) {
  const { lang, setLang } = useT()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={variant} size="sm" className={cn(className)} aria-label="Language">
          <Languages /> {langInfo(lang).name}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        {LANGUAGES.map((l) => (
          <DropdownMenuItem key={l.code} onSelect={() => setLang(l.code)} className="justify-between gap-6 py-2 text-base">
            {l.name}
            {l.code === lang && <Check className="size-4 text-primary" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
