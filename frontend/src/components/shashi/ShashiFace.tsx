import { useId } from 'react'

export const EMOTIONS = ['neutral', 'happy', 'laughing', 'thinking', 'sad', 'crying', 'surprised', 'worried'] as const
export type Emotion = (typeof EMOTIONS)[number]

const BROWS: Record<Emotion, [string, string]> = {
  neutral: ['M41 54 Q47 51 54 53', 'M66 53 Q73 51 79 54'],
  happy: ['M41 52 Q47 48 54 51', 'M66 51 Q73 48 79 52'],
  laughing: ['M41 51 Q47 47 54 50', 'M66 50 Q73 47 79 51'],
  thinking: ['M41 55 Q47 53 54 54', 'M66 49 Q73 45 79 49'],
  sad: ['M41 55 Q48 53 54 49', 'M66 49 Q72 53 79 55'],
  crying: ['M41 55 Q48 52 54 48', 'M66 48 Q72 52 79 55'],
  surprised: ['M41 49 Q47 44 54 48', 'M66 48 Q73 44 79 49'],
  worried: ['M41 54 Q48 52 54 50', 'M66 50 Q72 52 79 54'],
}

const MOUTH: Record<Emotion, { d: string; filled?: boolean }> = {
  neutral: { d: 'M53 90 Q60 92 67 90' },
  happy: { d: 'M51 89 Q60 97 69 89' },
  laughing: { d: 'M50 88 Q60 103 70 88 Q60 91 50 88Z', filled: true },
  thinking: { d: 'M54 91 Q61 91 67 88' },
  sad: { d: 'M52 93 Q60 87 68 93' },
  crying: { d: 'M51 94 Q60 84 69 94 Q60 91 51 94Z', filled: true },
  surprised: { d: 'M60 86 a4.5 5.5 0 1 0 0.01 0Z', filled: true },
  worried: { d: 'M51 91 Q55 88 58 91 Q62 93 65 90 Q67 89 69 91' },
}

/** Open mouth used while Ramu speaks; it opens and closes with CSS. */
const TALK: Record<Emotion, string> = {
  neutral: 'M53 88 Q60 96 67 88 Q60 90 53 88Z',
  happy: 'M51 88 Q60 99 69 88 Q60 91 51 88Z',
  laughing: 'M50 88 Q60 103 70 88 Q60 91 50 88Z',
  thinking: 'M54 88 Q60 95 66 88 Q60 90 54 88Z',
  sad: 'M52 93 Q60 85 68 93 Q60 95 52 93Z',
  crying: 'M51 94 Q60 84 69 94 Q60 96 51 94Z',
  surprised: 'M54 89 Q60 99 66 89 Q60 84 54 89Z',
  worried: 'M52 90 Q60 97 68 90 Q60 89 52 90Z',
}

/**
 * Ramu: an old village farmer in a saffron pagdi, white moustache and beard.
 * His brows, eyes and mouth change with the emotion; `talking` moves the mouth.
 */
export function ShashiFace({ emotion = 'neutral', talking = false, className, title }: { emotion?: Emotion; talking?: boolean; className?: string; title?: string }) {
  const uid = useId().replace(/:/g, '')
  const skin = `skin-${uid}`
  const pagdi = `pagdi-${uid}`
  const bg = `bg-${uid}`
  const closedHappy = emotion === 'happy' || emotion === 'laughing'
  const cheeks = closedHappy || emotion === 'surprised'
  const mouth = MOUTH[emotion]

  return (
    <svg viewBox="0 0 120 120" className={`shashi-face shashi-${emotion} ${className ?? ''}`} role="img" aria-label={title ?? 'Ramu'}>
      <defs>
        <radialGradient id={bg} cx="50%" cy="38%" r="70%">
          <stop offset="0" stopColor="#fff6dc" />
          <stop offset="1" stopColor="#f3d79a" />
        </radialGradient>
        <radialGradient id={skin} cx="45%" cy="40%" r="65%">
          <stop offset="0" stopColor="#d9a173" />
          <stop offset="1" stopColor="#b47548" />
        </radialGradient>
        <linearGradient id={pagdi} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f6a33b" />
          <stop offset="1" stopColor="#d9641c" />
        </linearGradient>
      </defs>

      <circle cx="60" cy="60" r="60" fill={`url(#${bg})`} />

      <g className="shashi-head">
        {/* ears */}
        <ellipse cx="30" cy="70" rx="5.5" ry="8.5" fill="#c18257" />
        <ellipse cx="90" cy="70" rx="5.5" ry="8.5" fill="#c18257" />
        <path d="M29 66 Q32 70 29 75" stroke="#99603a" strokeWidth="1.2" fill="none" />
        <path d="M91 66 Q88 70 91 75" stroke="#99603a" strokeWidth="1.2" fill="none" />

        {/* face */}
        <ellipse cx="60" cy="70" rx="30" ry="35" fill={`url(#${skin})`} />

        {/* wrinkles: forehead, crow's feet, smile lines */}
        <g stroke="#8f5a36" strokeWidth="1" fill="none" strokeLinecap="round" opacity=".55">
          <path d="M48 47.5 Q60 45.5 72 47.5" />
          <path d="M37 60 l-3 -1.5 M37 63 l-3.5 0.5 M83 60 l3 -1.5 M83 63 l3.5 0.5" />
          <path d="M44 68.5 Q48 70.5 52 68.5 M68 68.5 Q72 70.5 76 68.5" />
          <path d="M51 74 Q47 80 47 86 M69 74 Q73 80 73 86" />
        </g>

        {/* beard */}
        <path d="M31 76 Q33 101 60 109 Q87 101 89 76 Q85 93 72 97 Q60 100 48 97 Q35 93 31 76Z" fill="#f2eee6" />
        <path d="M36 88 l1 3 M42 95 l1 2 M50 99 l0.5 2 M70 99 l-0.5 2 M78 95 l-1 2 M84 88 l-1 3" stroke="#d9d3c6" strokeWidth="1" strokeLinecap="round" />

        {/* cheeks */}
        {cheeks && (
          <g fill="#e2725b" opacity=".35">
            <ellipse cx="42" cy="76" rx="5.5" ry="3.2" />
            <ellipse cx="78" cy="76" rx="5.5" ry="3.2" />
          </g>
        )}

        {/* eyes */}
        <g className="shashi-eyes">
          {closedHappy ? (
            <g stroke="#2b1a10" strokeWidth="2.4" fill="none" strokeLinecap="round">
              <path d="M44 64 Q48 58.5 52 64" />
              <path d="M68 64 Q72 58.5 76 64" />
            </g>
          ) : emotion === 'crying' ? (
            <g stroke="#2b1a10" strokeWidth="2.4" fill="none" strokeLinecap="round">
              <path d="M44 61 Q48 65.5 52 61" />
              <path d="M68 61 Q72 65.5 76 61" />
            </g>
          ) : (
            <g className="shashi-blink">
              {emotion === 'surprised' && (
                <>
                  <ellipse cx="48" cy="62" rx="5" ry="5.6" fill="#fff" />
                  <ellipse cx="72" cy="62" rx="5" ry="5.6" fill="#fff" />
                </>
              )}
              <ellipse cx={emotion === 'thinking' ? 49.5 : 48} cy={emotion === 'thinking' ? 60 : 62} rx={emotion === 'surprised' ? 3 : 3.3} ry={emotion === 'surprised' ? 3.4 : 3.7} fill="#2b1a10" />
              <ellipse cx={emotion === 'thinking' ? 73.5 : 72} cy={emotion === 'thinking' ? 60 : 62} rx={emotion === 'surprised' ? 3 : 3.3} ry={emotion === 'surprised' ? 3.4 : 3.7} fill="#2b1a10" />
              <circle cx={emotion === 'thinking' ? 50.5 : 49} cy={emotion === 'thinking' ? 59 : 61} r="1" fill="#fff" />
              <circle cx={emotion === 'thinking' ? 74.5 : 73} cy={emotion === 'thinking' ? 59 : 61} r="1" fill="#fff" />
              {/* heavy lids for sad and worried */}
              {(emotion === 'sad' || emotion === 'worried') && (
                <g fill="#b97a4d">
                  <path d="M43 58 L54 58 L54 61 Q48 58.5 43 62Z" />
                  <path d="M66 58 L77 58 L77 62 Q72 58.5 66 61Z" />
                </g>
              )}
            </g>
          )}
        </g>

        {/* bushy white brows */}
        <g stroke="#f4f1ea" strokeWidth="3.6" strokeLinecap="round" fill="none" className="shashi-brows">
          <path d={BROWS[emotion][0]} />
          <path d={BROWS[emotion][1]} />
        </g>

        {/* nose */}
        <path d="M57 63 Q56 73 52.5 76.5 Q56.5 79.5 60 78.5 Q63.5 79.5 67.5 76.5 Q64 73 63 63" fill="#a96a41" opacity=".55" />

        {/* mouth */}
        {talking ? (
          <path className="shashi-talk" d={TALK[emotion]} fill="#6b2a1e" />
        ) : mouth.filled ? (
          <path d={mouth.d} fill="#6b2a1e" />
        ) : (
          <path d={mouth.d} stroke="#5a2a1a" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        )}

        {/* moustache */}
        <path
          className="shashi-mooch"
          d="M60 80 C52 76.5 44 77.5 38 83.5 C34.5 87 31 85.5 30.5 82 C30 88 35.5 92 42 89.5 C48 87.5 54 85.5 60 84.5 C66 85.5 72 87.5 78 89.5 C84.5 92 90 88 89.5 82 C89 85.5 85.5 87 82 83.5 C76 77.5 68 76.5 60 80Z"
          fill="#fbf9f4"
          stroke="#ddd6c8"
          strokeWidth=".8"
        />

        {/* pagdi (turban) */}
        <path d="M25 52 Q22 22 60 15 Q98 22 95 52 Q80 43 60 45 Q40 43 25 52Z" fill={`url(#${pagdi})`} />
        <g stroke="#b9500f" strokeWidth="1.6" fill="none" strokeLinecap="round" opacity=".7">
          <path d="M29 45 Q50 27 88 31" />
          <path d="M28 37 Q52 20 82 23" />
          <path d="M34 50 Q55 35 93 43" />
        </g>
        <path d="M25 52 Q40 43 60 45 Q80 43 95 52" stroke="#ffd08a" strokeWidth="2" fill="none" />
        <path d="M84 24 Q94 18 97 27 Q92 26 88 30Z" fill="#e57a24" />
        {/* tilak */}
        <path d="M60 47.5 v4" stroke="#d6331f" strokeWidth="2" strokeLinecap="round" />
      </g>

      {/* extras by emotion */}
      {emotion === 'crying' && (
        <g fill="#5bb8f0">
          <path className="shashi-tear" d="M46 66 q-2.6 4.6 0 6.4 q2.6 -1.8 0 -6.4Z" />
          <path className="shashi-tear shashi-tear-2" d="M74 66 q-2.6 4.6 0 6.4 q2.6 -1.8 0 -6.4Z" />
          <path d="M44.5 65 Q43 72 44 80" stroke="#8fd0f7" strokeWidth="1.6" fill="none" opacity=".8" />
          <path d="M75.5 65 Q77 72 76 80" stroke="#8fd0f7" strokeWidth="1.6" fill="none" opacity=".8" />
        </g>
      )}
      {emotion === 'sad' && <path className="shashi-tear" d="M76 67 q-2 3.6 0 5 q2 -1.4 0 -5Z" fill="#5bb8f0" />}
      {emotion === 'worried' && <path className="shashi-sweat" d="M89 44 q-3.4 6 0 8.4 q3.4 -2.4 0 -8.4Z" fill="#7cc6f2" />}
      {emotion === 'thinking' && (
        <g fill="#fff" stroke="#e1c48a" strokeWidth="1">
          <circle className="shashi-dot" cx="96" cy="24" r="3" />
          <circle className="shashi-dot shashi-dot-2" cx="104" cy="15" r="4" />
          <circle className="shashi-dot shashi-dot-3" cx="112" cy="5" r="5" />
        </g>
      )}
      {emotion === 'surprised' && (
        <g stroke="#d9641c" strokeWidth="2.2" strokeLinecap="round" className="shashi-pop">
          <path d="M14 30 l6 4 M10 44 l7 1 M106 30 l-6 4 M110 44 l-7 1" />
        </g>
      )}
      {emotion === 'laughing' && (
        <g className="shashi-pop" fill="#d9641c" fontSize="11" fontWeight="700" fontFamily="sans-serif">
          <text x="94" y="30">ha</text>
          <text x="8" y="36">ha</text>
        </g>
      )}
    </svg>
  )
}
