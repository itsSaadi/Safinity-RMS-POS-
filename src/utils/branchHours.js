import { formatWallClock } from './format'

function minutesOfDay(value) {
  const match = String(value || '').trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return null
  return hour * 60 + minute
}

function minutesNow(date, timeZone) {
  const tz = timeZone || 'Asia/Karachi'
  try {
    const bag = {}
    for (const part of new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date)) {
      if (part.type !== 'literal') bag[part.type] = part.value
    }
    const hour = bag.hour === '24' ? 0 : Number(bag.hour)
    const minute = Number(bag.minute)
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return date.getHours() * 60 + date.getMinutes()
    return hour * 60 + minute
  } catch {
    return date.getHours() * 60 + date.getMinutes()
  }
}

/** Live open/closed window from the branch hours on /me. */
export function readBranchGate(branch, now = new Date()) {
  if (!branch || typeof branch !== 'object') return { known: false, closed: false }
  const openMin = minutesOfDay(branch.openingTime)
  const closeMin = minutesOfDay(branch.closingTime)
  if (openMin == null || closeMin == null) return { known: false, closed: false }

  const nowMin = minutesNow(now, branch.timezone)
  const overnight = closeMin <= openMin
  const accepting = overnight
    ? (nowMin >= openMin || nowMin < closeMin)
    : (nowMin >= openMin && nowMin < closeMin)
  const opensToday = !accepting && (overnight || nowMin < openMin)

  return {
    known: true,
    closed: !accepting,
    name: branch.name || '',
    openLabel: formatWallClock(branch.openingTime),
    closeLabel: formatWallClock(branch.closingTime),
    opensAt: formatWallClock(branch.openingTime),
    opensWhen: accepting ? '' : (opensToday ? 'Today' : 'Tomorrow'),
  }
}

export function closedCartMessage(gate) {
  if (!gate?.opensAt) return 'Branch is closed.'
  const when = gate.opensWhen ? `${gate.opensWhen.toLowerCase()} at ` : ''
  return `Branch is closed. Opens ${when}${gate.opensAt}.`
}
