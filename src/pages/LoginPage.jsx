import { useState } from 'react'
import { motion } from 'framer-motion'
import { restaurant } from '../data/catalog'
import { BusySpinner } from '../components/ui/ModuleLoader'
import PasswordField from '../components/ui/PasswordField'

const SHOTS = [
  {
    src: '/login/pos-kitchen.png',
    alt: 'Kitchen display',
    style: {
      top: '8%',
      left: '2%',
      width: '78%',
      rotate: -9,
      zIndex: 1,
    },
  },
  {
    src: '/login/pos-orders.png',
    alt: 'Today orders',
    style: {
      top: '22%',
      left: '18%',
      width: '82%',
      rotate: 7,
      zIndex: 2,
    },
  },
  {
    src: '/login/pos-home.jpg',
    alt: 'POS counter',
    style: {
      top: '38%',
      left: '6%',
      width: '86%',
      rotate: -3,
      zIndex: 3,
    },
  },
]

export default function LoginPage({ onSubmit, busy, error }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  const handleSubmit = (event) => {
    event.preventDefault()
    onSubmit?.(email.trim(), password)
  }

  return (
    <div className="relative min-h-dvh overflow-hidden bg-[#e8eef8] text-[#0f172a]">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_20%_20%,rgba(14,116,144,0.18),transparent_55%),radial-gradient(ellipse_at_90%_10%,rgba(15,23,42,0.12),transparent_45%),linear-gradient(160deg,#dbe7f6_0%,#eef3fb_42%,#d7e4f4_100%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:linear-gradient(rgba(15,23,42,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(15,23,42,0.04)_1px,transparent_1px)] [background-size:28px_28px]"
      />

      <div className="relative mx-auto grid min-h-dvh max-w-[1400px] lg:grid-cols-[1.15fr_0.85fr]">
        <section className="relative hidden min-h-dvh items-center justify-center overflow-hidden px-8 py-12 lg:flex">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="relative h-[min(78vh,640px)] w-full max-w-[720px]"
            style={{ perspective: '1400px' }}
          >
            {SHOTS.map((shot, index) => (
              <motion.figure
                key={shot.src}
                initial={{ opacity: 0, y: 48, rotate: shot.style.rotate + (index === 1 ? 10 : -8), scale: 0.96 }}
                animate={{ opacity: 1, y: 0, rotate: shot.style.rotate, scale: 1 }}
                transition={{ duration: 0.75, delay: 0.1 + index * 0.14, ease: [0.22, 1, 0.36, 1] }}
                whileHover={{ y: -6, scale: 1.02, transition: { duration: 0.25 } }}
                className="absolute overflow-hidden rounded-[18px] border border-white/70 bg-white shadow-[0_24px_60px_-20px_rgba(15,23,42,0.45),0_8px_20px_-8px_rgba(15,23,42,0.25)]"
                style={{
                  top: shot.style.top,
                  left: shot.style.left,
                  width: shot.style.width,
                  zIndex: shot.style.zIndex,
                  transformOrigin: '50% 60%',
                }}
              >
                <img src={shot.src} alt={shot.alt} className="block h-auto w-full select-none" draggable={false} />
              </motion.figure>
            ))}
          </motion.div>
        </section>

        <section className="relative flex min-h-dvh items-center justify-center px-5 py-10 sm:px-8">
          <motion.div
            initial={{ opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.45, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-[420px]"
          >
            <div className="mb-8 flex items-center gap-3 lg:hidden">
              <div className="relative h-20 w-full overflow-hidden rounded-2xl border border-white/80 bg-white/50 shadow-[0_12px_30px_-16px_rgba(15,23,42,0.35)]">
                <img src="/login/pos-home.jpg" alt="" className="h-full w-full object-cover object-top" />
              </div>
            </div>

            <div className="rounded-[28px] border border-white/70 bg-white/85 p-7 shadow-[0_20px_50px_-24px_rgba(15,23,42,0.35)] backdrop-blur-md sm:p-8">
              <img
                src="/main-logo.icon.png"
                alt=""
                className="h-12 w-12 rounded-2xl border border-[#e2e8f0] bg-white object-contain p-1"
              />
              <p className="mt-5 font-sans text-3xl font-bold leading-tight text-[#0f172a] sm:text-4xl">
                {restaurant.name}
              </p>
              <p className="mt-2 font-sans text-sm text-[#64748b]">Sign in to continue</p>

              <form onSubmit={handleSubmit} className="mt-7 space-y-3.5">
                <label className="block text-[11px] font-bold uppercase tracking-[0.14em] text-[#64748b]">
                  Email
                  <input
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    type="email"
                    required
                    autoComplete="username"
                    className="mt-1.5 h-12 w-full rounded-2xl border border-[#d9e4f5] bg-[#f8fafc] px-3.5 text-sm font-semibold normal-case tracking-normal text-[#0f172a] outline-none transition focus:border-[#0f766e] focus:bg-white"
                  />
                </label>
                <PasswordField
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  inputClassName="border-[#d9e4f5] bg-[#f8fafc] focus:border-[#0f766e] focus:bg-white"
                />
                {error ? <p className="text-sm font-semibold text-[#be123c]">{error}</p> : null}
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-[#0f766e] text-sm font-extrabold text-white shadow-[0_10px_24px_-12px_rgba(15,118,110,0.8)] transition hover:bg-[#0d9488] active:translate-y-px disabled:opacity-60"
                >
                  {busy ? (
                    <>
                      <BusySpinner /> Sign in
                    </>
                  ) : (
                    'Sign in'
                  )}
                </button>
              </form>
            </div>
          </motion.div>
        </section>
      </div>
    </div>
  )
}
