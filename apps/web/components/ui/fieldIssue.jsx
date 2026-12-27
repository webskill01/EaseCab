import { useTranslations } from 'next-intl'

/** Red border for a field that is missing or wrong. */
export const BAD = '!border-ec-danger ring-1 ring-ec-danger'

/** Brings the first missing or wrong field into view: it carries `data-field="<key>"` inside `root`. */
export function showField(root, key) {
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  root?.querySelector(`[data-field="${key}"]`)?.scrollIntoView?.({ block: 'center', behavior: calm ? 'auto' : 'smooth' })
}

/** Red "! Required" chip on the corner of a missing field ("! Check this" when it is filled in but
 * wrong). Goes away with the red border. The parent must be `relative`. */
export function BadChip({ bad, wrong = false }) {
  const t = useTranslations('common.field')
  if (!bad) return null
  return (
    <span className="pointer-events-none absolute -top-2.5 right-2.5 z-10 inline-flex animate-ec-pop items-center gap-1 rounded-full border-[1.5px] border-white bg-ec-danger py-0.5 pl-0.5 pr-2 text-[10.5px] font-extrabold leading-[1.3] text-white">
      <span aria-hidden="true" className="flex h-[13px] w-[13px] items-center justify-center rounded-full bg-white text-[10px] font-black leading-none text-ec-danger">!</span>
      {t(wrong ? 'check' : 'required')}
    </span>
  )
}

/** Under a field that is filled in but cannot be right: the red border alone would not say why. */
export function FieldNote({ children }) {
  return <p role="alert" className="mt-1.5 text-[12px] font-bold text-ec-danger">{children}</p>
}
