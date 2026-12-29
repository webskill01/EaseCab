'use client'

import { Moon, Sun } from 'lucide-react'

/** Light / dark switch. The choice is kept in localStorage; layout.jsx applies it before paint. */
export function ThemeToggle() {
  function toggle() {
    const dark = document.documentElement.classList.toggle('dark')
    try { localStorage.setItem('ec-theme', dark ? 'dark' : 'light') } catch { /* private mode: still switches for this visit */ }
  }

  // Label follows the html.dark class through CSS, so no state and no hydration mismatch.
  return (
    <button
      type="button"
      onClick={toggle}
      className="flex h-10 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium text-ec-ink60 transition hover:bg-ec-sky hover:text-ec-ink"
    >
      <Moon size={16} className="dark:hidden" />
      <Sun size={16} className="hidden dark:block" />
      <span className="dark:hidden">Dark mode</span>
      <span className="hidden dark:inline">Light mode</span>
    </button>
  )
}
