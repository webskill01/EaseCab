/** Short floating message (same look as the Fuel map toast). */
export function PapersToast({ msg }) {
  if (!msg) return null
  return <p role="status" className="fixed inset-x-6 bottom-24 z-40 mx-auto w-fit max-w-full animate-ec-fade rounded-ec-chip bg-ec-ink px-4 py-2.5 text-center text-[13px] font-bold text-white shadow-ec-float">{msg}</p>
}
