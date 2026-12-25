/** Red border for a field that is missing or wrong. */
export const BAD = '!border-ec-danger ring-1 ring-ec-danger'

/** Brings the first missing or wrong field into view: it carries `data-field="<key>"` inside `root`. */
export function showField(root, key) {
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  root?.querySelector(`[data-field="${key}"]`)?.scrollIntoView?.({ block: 'center', behavior: calm ? 'auto' : 'smooth' })
}

/** Under a field that is filled in but cannot be right: the red border alone would not say why. */
export function FieldNote({ children }) {
  return <p role="alert" className="mt-1.5 text-[12px] font-bold text-ec-danger">{children}</p>
}
