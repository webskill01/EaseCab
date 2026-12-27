'use client'

import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Swap } from '@/components/ui/icons'
import { CityPicker } from './CityPicker'
import { VehicleChips } from './VehicleChips'
import { BAD, BadChip, FieldNote, showField } from '@/components/ui/fieldIssue'
import { toPhoneDigits } from '@/features/auth/lib/phoneDigits'
import { postIssues, isFutureDateTime, todayStr } from '../lib/postForm'

const SECTION = 'rounded-ec-card border border-ec-line bg-white p-3.5'
const FIELD = 'h-12 w-full rounded-xl border border-ec-line bg-white px-3 text-[14px] font-semibold text-ec-ink outline-none'
const LABEL = 'mb-1.5 block text-[12.5px] font-bold uppercase tracking-wide text-ec-ink40'

/**
 * Structured Post-a-Ride form (SCREENS §5). Controlled — the parent owns `form`
 * (so the paste tab's "Edit fields" can prefill it) and merges partials via
 * `onChange`. A tap on the sticky Post button with gaps marks them red and scrolls to the first.
 *
 * @param {object} props
 * @param {object} props.form - postForm state
 * @param {(patch: object) => void} props.onChange
 * @param {() => void} props.onSubmit
 * @param {boolean} props.submitting
 * @param {boolean} [props.gated] - ineligible to post: keep the button live so a tap opens the gate
 */
export function PostForm({ form, onChange, onSubmit, submitting, gated = false }) {
  const t = useTranslations('post')
  // Gated users get a tappable button even on an empty form — the tap explains the gate.
  const [tried, setTried] = useState(false)
  const issues = tried && !gated ? postIssues(form) : []
  const bad = (k) => issues.includes(k)
  const root = useRef(null)
  // Button stays tappable: an incomplete form shows what's missing instead of greying out.
  const post = () => {
    const [wrong] = gated ? [] : postIssues(form)
    if (!wrong) { onSubmit(); return }
    setTried(true)
    showField(root.current, wrong === 'past' ? 'date' : wrong)
  }
  const pastSlot = Boolean(form.date && form.time && !isFutureDateTime(form.date, form.time))
  const onPhone = (e) => onChange({ phone: toPhoneDigits(e.target.value) })

  return (
    <div ref={root} className="flex min-h-0 flex-1 flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-4 pb-2.5 pt-2.5">
      {/* Route */}
      <section className={SECTION} data-tour="post-route">
        <div className="flex flex-col gap-2">
          <div data-field="from"><CityPicker label={t('post.from')} value={form.from} bad={bad('from')} onPick={(c) => onChange({ from: c })} /></div>
          <div className="flex justify-center">
            <button
              type="button"
              aria-label={t('post.swap')}
              onClick={() => onChange({ from: form.to, to: form.from })}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-ec-line bg-ec-bg text-ec-blue"
            >
              <Swap size={16} />
            </button>
          </div>
          <div data-field="to"><CityPicker label={t('post.to')} value={form.to} bad={bad('to')} onPick={(c) => onChange({ to: c })} /></div>
        </div>
      </section>

      <div data-tour="post-details" className="flex flex-col gap-2.5">
      {/* Vehicle */}
      <section className={SECTION} data-field="vehicle">
        <span className={LABEL}>{t('post.vehicle')}</span>
        <VehicleChips value={form.vehicle} bad={bad('vehicle')} onChange={(v) => onChange({ vehicle: v })} />
      </section>

      {/* When + Fare */}
      <section className={SECTION}>
        <div className="flex gap-3">
          <label className="flex-1" data-field="date">
            <span className={LABEL}>{t('post.date')}</span>
            <span className="relative block"><input type="date" min={todayStr()} value={form.date} onChange={(e) => onChange({ date: e.target.value })} aria-invalid={bad('date') || pastSlot} className={`${FIELD} ${bad('date') || pastSlot ? BAD : ''}`} aria-label={t('post.date')} /><BadChip bad={bad('date') || pastSlot} wrong={Boolean(form.date)} /></span>
          </label>
          <label className="flex-1" data-field="time">
            <span className={LABEL}>{t('post.time')}</span>
            <span className="relative block"><input type="time" value={form.time} onChange={(e) => onChange({ time: e.target.value })} aria-invalid={bad('time') || pastSlot} className={`${FIELD} ${bad('time') || pastSlot ? BAD : ''}`} aria-label={t('post.time')} /><BadChip bad={bad('time') || pastSlot} wrong={Boolean(form.time)} /></span>
          </label>
        </div>
        {pastSlot && <FieldNote>{t('post.pastDateError')}</FieldNote>}
        <label className="mt-3 block">
          <span className={LABEL}>{t('post.fare')}</span>
          <div className="flex items-center gap-2">
            <span className="text-[16px] font-bold text-ec-ink40">₹</span>
            <input inputMode="numeric" value={form.fare} onChange={(e) => onChange({ fare: e.target.value.replace(/\D/g, '') })} className={FIELD} aria-label={t('post.fare')} />
          </div>
        </label>
      </section>
      </div>

      {/* Contact */}
      <section className={SECTION} data-tour="post-contact" data-field="phone">
        <span className={LABEL}>{t('post.contact')}</span>
        <div className="flex items-center gap-2">
          <span className="flex h-12 items-center rounded-xl border border-ec-line bg-ec-bg px-3 text-[14px] font-bold text-ec-ink">+91</span>
          <span className="relative block min-w-0 flex-1"><input inputMode="numeric" maxLength={10} value={form.phone} onChange={onPhone} aria-invalid={bad('phone')} className={`${FIELD} ${bad('phone') ? BAD : ''}`} aria-label={t('post.contact')} /><BadChip bad={bad('phone')} wrong={Boolean(form.phone)} /></span>
        </div>
        <p className="mt-1.5 text-[11.5px] leading-snug text-ec-ink40">{t('post.autofilledNote')}</p>
      </section>

      {/* Notes */}
      <section className={SECTION}>
        <span className={LABEL}>{t('post.notes')}</span>
        <textarea
          value={form.notes}
          onChange={(e) => onChange({ notes: e.target.value })}
          rows={2}
          aria-label={t('post.notes')}
          className="w-full rounded-xl border border-ec-line bg-white p-3 text-[14px] font-semibold text-ec-ink outline-none"
        />
      </section>

      </div>

      {/* Pinned action bar — a shrink-0 flex-child footer OUTSIDE the scroll body
          (P13-1 root-cause fix). A sticky last-child had no room to pin against and
          rode along with the content; a real flex footer always stays at the bottom. */}
      <div data-tour="post-submit" className="shrink-0 border-t border-ec-line bg-white px-4 py-3">
        <button
          type="button"
          disabled={submitting}
          onClick={post}
          className={`h-11 w-full rounded-xl text-[14.5px] font-extrabold text-white ${
            !submitting ? 'bg-ec-blue shadow-ec-blue' : 'bg-ec-disabled shadow-none'
          }`}
        >
          {submitting ? '…' : t('post.submit')}
        </button>
      </div>
    </div>
  )
}
