import { formatPlate } from '../lib/papersView'

const PLATE_TAG = 'IND'

/** Number-plate badge: blue IND strip + spaced registration (mockup `.plate`). */
export function Plate({ regn, big = false }) {
  return (
    <span className="inline-flex items-stretch overflow-hidden rounded-[7px] border-2 border-ec-ink bg-white font-extrabold leading-none tracking-[0.06em] text-ec-ink">
      <span className="flex items-center bg-ec-blueInk px-1 text-[8px] tracking-tight text-white">{PLATE_TAG}</span>
      <span className={`whitespace-nowrap tabular-nums ${big ? 'px-[11px] py-[7px] text-[20px]' : 'px-[9px] py-1.5 text-[16px]'}`}>{formatPlate(regn)}</span>
    </span>
  )
}
