import { useState } from 'react'

export default function FoodImage({ src, alt, className = '', fallbackSrc = '' }) {
  const [failed, setFailed] = useState(false)
  const showProduct = Boolean(src) && !failed

  return (
    <div className={`relative overflow-hidden bg-[linear-gradient(145deg,#3f2a22,#1f2937_55%,#9a3412)] ${className}`}>
      {showProduct ? (
        <img
          src={src}
          alt={alt}
          className="h-full w-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : fallbackSrc ? (
        <div className="grid h-full w-full place-items-center bg-[#f1f5f9]">
          <img src={fallbackSrc} alt="" className="h-[55%] w-[55%] object-contain" />
        </div>
      ) : (
        <div className="grid h-full w-full place-items-center">
          <span className="font-display text-4xl text-white/80">{alt?.slice(0, 1) || 'O'}</span>
        </div>
      )}
    </div>
  )
}
