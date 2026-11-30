import { VEHICLE_LOOKUP } from '@easecab/shared'

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const REGN_RE = /^([A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}|\d{2}BH\d{4}[A-Z]{1,2})$/ // mirrors @easecab/shared regnNoSchema
const MIN_MS = 60 * 1000
const MIN_PER_HOUR = 60
const MIN_PER_DAY = 1440
const RING_DAYS_MAX = 99
const RING_MONTHS_MAX = 730

/** Colour classes per urgency tone (full literals so Tailwind keeps them). */
export const TONE = Object.freeze({
  red: { stripe: 'bg-ec-danger', fill: 'fill-ec-dangerBg', stroke: 'stroke-ec-danger', tx: 'text-ec-dangerTx', chip: 'bg-ec-dangerBg text-ec-dangerTx' },
  amber: { stripe: 'bg-ec-warning', fill: 'fill-ec-warnBg', stroke: 'stroke-ec-warning', tx: 'text-ec-amberTx', chip: 'bg-ec-warnBg text-ec-amberTx' },
  green: { stripe: 'bg-ec-success', fill: 'fill-ec-successBg', stroke: 'stroke-ec-success', tx: 'text-ec-successTx', chip: 'bg-ec-successBg text-ec-successTx' },
  unknown: { stripe: 'bg-ec-line', fill: 'fill-ec-bg', stroke: 'stroke-ec-line', tx: 'text-ec-ink60', chip: 'bg-ec-bg text-ec-ink60' },
})

/** Where "Renew" goes per paper (parivahan.gov.in; insurance has no govt portal). */
export const RENEW_URL = Object.freeze({
  ins: 'https://www.policybazaar.com/motor-insurance/',
  fit: 'https://vahan.parivahan.gov.in/vahanservice/vahan/ui/statevalidation/homepage.xhtml',
  puc: 'https://puc.parivahan.gov.in/puc/',
  tax: 'https://vahan.parivahan.gov.in/vahanservice/vahan/ui/statevalidation/homepage.xhtml',
  pmt: 'https://vahan.parivahan.gov.in/onlinepermit/',
})

/** 'PB01C9079' → 'PB 01 C 9079'; BH series '22BH1234AB' → '22 BH 1234 AB'. */
export function formatPlate(regn) {
  const bh = regn.match(/^(\d{2})(BH)(\d{4})([A-Z]{1,2})$/)
  if (bh) return bh.slice(1).join(' ')
  const m = regn.match(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{1,4})$/)
  return m ? m.slice(1).filter(Boolean).join(' ') : regn
}

/** Live formatting while typing a plate: tolerates partial input ('PB01C' → 'PB 01 C'). */
export function formatPlateInput(raw) {
  const s = String(raw).toUpperCase().replace(/[^A-Z0-9]/g, '')
  return s.replace(/^([A-Z]{2})(\d{1,2})([A-Z]{1,3})?(\d{0,4}).*$/, (_m, a, b, c, d) => [a, b, c, d].filter(Boolean).join(' '))
}

/** Plate as the server sees it (spaces/dashes stripped, uppercase). */
export const normalisePlate = (raw) => String(raw).replace(/[\s-]/g, '').toUpperCase()

export const isValidRegn = (raw) => REGN_RE.test(normalisePlate(raw))

/** Circle label from days left; `unit` is an i18n key under papers.ring.* */
export function ringLabel(n) {
  if (n < 0) return { big: '!', unit: 'expired' }
  if (n === 0) return { big: '0', unit: 'today' }
  if (n <= RING_DAYS_MAX) return { big: String(n), unit: n === 1 ? 'day' : 'days' }
  if (n < RING_MONTHS_MAX) return { big: String(Math.round(n / 30)), unit: 'months' }
  return { big: String(Math.round(n / 365)), unit: 'years' }
}

/** 'YYYY-MM-DD' → '28 Dec 2026' (date-only string, no timezone shift). */
export function expiryDate(iso) {
  const [y, m, d] = iso.split('-').map(Number)
  return `${d} ${MON[m - 1]} ${y}`
}

/** Split docs into "Needs action" (expired/soon, soonest first) and "Valid". Unknown dates go to valid. */
export function groupDocs(docs) {
  const needs = docs.filter((d) => d.tone === 'red' || d.tone === 'amber').sort((a, b) => a.daysLeft - b.daysLeft)
  const valid = docs.filter((d) => !needs.includes(d))
  return { needs, valid }
}

/** One paper's reminder prefs; a missing key means on, all days (API contract). */
export function alertOf(alerts, type, allDays) {
  const a = alerts?.[type]
  return { on: a ? a.on : true, days: a ? a.days : allDays }
}

/** Worst tone among papers that need action: red beats amber. */
export const worstTone = (needs) => (needs.some((d) => d.tone === 'red') ? 'red' : 'amber')

/** Totals across vehicles for the list banner and the Seva tile badge. */
export function dueTotals(vehicles) {
  const docs = (vehicles ?? []).flatMap((v) => v.documents)
  const expired = docs.filter((d) => d.tone === 'red').length
  const soon = docs.filter((d) => d.tone === 'amber').length
  return { expired, soon, due: expired + soon }
}

/** Relative "2 hours ago" in the app locale ('hinglish' is not a BCP-47 tag, so it reads as en-IN). */
export function agoLabel(iso, locale = 'en') {
  const rtf = new Intl.RelativeTimeFormat(locale === 'hinglish' ? 'en-IN' : locale, { numeric: 'auto' })
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / MIN_MS))
  if (mins < MIN_PER_HOUR) return rtf.format(-mins, 'minute')
  if (mins < MIN_PER_DAY) return rtf.format(-Math.round(mins / MIN_PER_HOUR), 'hour')
  return rtf.format(-Math.round(mins / MIN_PER_DAY), 'day')
}

/** Add-sheet error key (papers.addSheet.error.*) from the API error. */
export function addErrorKey(e) {
  if (e?.status === 422) return /limit/i.test(e.message) ? 'limit' : /not found/i.test(e.message) ? 'notFound' : 'mismatch'
  if (e?.status === 429) return 'rate'
  if (e?.status === 503) return 'down'
  return 'generic'
}

/** How many vehicles this account may save: free 2, member 5 (API enforces the same). */
export const vehicleLimit = (member) => (member ? VEHICLE_LOOKUP.MEMBER_MAX_VEHICLES : VEHICLE_LOOKUP.FREE_MAX_VEHICLES)
