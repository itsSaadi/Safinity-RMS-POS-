import { usePandaSmile } from '../context/PandaSmile'

export default function EmptyBasket({ className = '' }) {
  const { smiling } = usePandaSmile()

  return (
    <svg viewBox="0 0 220 190" className={`mx-auto ${className || 'h-40 w-40'}`} aria-hidden="true">
      <ellipse cx="110" cy="176" rx="54" ry="6" fill="#e2e8f0" />
      <path d="M62 88c2-38 94-38 96 0" fill="none" stroke="#c4a574" strokeWidth="7" strokeLinecap="round" />
      <path d="M40 98h140l-12 60c-1 10-10 16-20 16H72c-10 0-19-6-20-16L40 98z" fill="#f6e7cf" stroke="#d7b98a" strokeWidth="3" />
      <path d="M52 118h116M56 136h108M60 154h100" stroke="#e7d3b1" strokeWidth="2" />
      <path d="M86 100l-8 72M110 100v74M134 100l8 72" stroke="#e7d3b1" strokeWidth="2" />
      <ellipse cx="110" cy="100" rx="72" ry="15" fill="#f8efdf" stroke="#c4a574" strokeWidth="5" />
      <ellipse cx="74" cy="102" rx="12" ry="7" fill="#1f2937" />
      <ellipse cx="146" cy="102" rx="12" ry="7" fill="#1f2937" />
      <ellipse cx="76" cy="102" rx="5" ry="3.5" fill="#f8fafc" />
      <ellipse cx="144" cy="102" rx="5" ry="3.5" fill="#f8fafc" />
      <g transform="rotate(-6 110 68)">
        <circle cx="86" cy="44" r="11" fill="#1f2937" />
        <circle cx="134" cy="44" r="11" fill="#1f2937" />
        <circle cx="90" cy="46" r="3.5" fill="#fff" opacity="0.28" />
        <circle cx="138" cy="46" r="3.5" fill="#fff" opacity="0.28" />
        <circle cx="110" cy="68" r="30" fill="#fff" stroke="#1f2937" strokeWidth="2.5" />
        <ellipse cx="97" cy="70" rx="10" ry="12" fill="#1f2937" transform="rotate(-16 97 70)" />
        <ellipse cx="123" cy="70" rx="10" ry="12" fill="#1f2937" transform="rotate(16 123 70)" />
        <path d="M91 66c4 5 10 5 12 1" fill="#fff" />
        <path d="M117 67c2 4 8 4 12-1" fill="#fff" />
        <circle cx="97" cy="72" r="1.8" fill="#1f2937" />
        <circle cx="123" cy="72" r="1.8" fill="#1f2937" />
        <path d={smiling ? 'M86 56c5-2 12-2 15 1' : 'M86 58c5 4 12 4 15 1'} fill="none" stroke="#1f2937" strokeWidth="2" strokeLinecap="round" />
        <path d={smiling ? 'M134 56c-5-2-12-2-15 1' : 'M134 58c-5 4-12 4-15 1'} fill="none" stroke="#1f2937" strokeWidth="2" strokeLinecap="round" />
        <ellipse cx="110" cy="82" rx="3.2" ry="2.2" fill="#1f2937" />
        <path
          d={smiling ? 'M99 89c4 7 18 7 22 0' : 'M99 93c4-6 18-6 22 0'}
          fill="none"
          stroke="#1f2937"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <ellipse cx="84" cy="84" rx="5" ry="3" fill="#fecdd3" />
        <ellipse cx="136" cy="84" rx="5" ry="3" fill="#fecdd3" />
        {smiling ? null : <path d="M133 80c3 8 1 13-2.2 13s-4.2-5-2-13c1-3 3.2-3 4.2 0z" fill="#7dd3fc" />}
      </g>
    </svg>
  )
}
