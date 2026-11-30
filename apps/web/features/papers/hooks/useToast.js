'use client'
import { useCallback, useEffect, useState } from 'react'

const TOAST_MS = 2400

/** One short message at a time, auto-hides. @returns {[string|null, (msg: string) => void]} */
export function useToast() {
  const [msg, setMsg] = useState(null)
  useEffect(() => {
    if (!msg) return undefined
    const id = setTimeout(() => setMsg(null), TOAST_MS)
    return () => clearTimeout(id)
  }, [msg])
  return [msg, useCallback((m) => setMsg(m), [])]
}
