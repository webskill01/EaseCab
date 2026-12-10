/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ['class'],
  content: [
    './app/**/*.{js,jsx}',
    './components/**/*.{js,jsx}',
    './features/**/*.{js,jsx}',
  ],
  theme: {
    container: {
      center: true,
      padding: '2rem',
      screens: { '2xl': '1400px' },
    },
    extend: {
      colors: {
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        primary: {
          DEFAULT: 'hsl(var(--primary))',
          foreground: 'hsl(var(--primary-foreground))',
        },
        secondary: {
          DEFAULT: 'hsl(var(--secondary))',
          foreground: 'hsl(var(--secondary-foreground))',
        },
        destructive: {
          DEFAULT: 'hsl(var(--destructive))',
          foreground: 'hsl(var(--destructive-foreground))',
        },
        muted: {
          DEFAULT: 'hsl(var(--muted))',
          foreground: 'hsl(var(--muted-foreground))',
        },
        accent: {
          DEFAULT: 'hsl(var(--accent))',
          foreground: 'hsl(var(--accent-foreground))',
        },
        popover: {
          DEFAULT: 'hsl(var(--popover))',
          foreground: 'hsl(var(--popover-foreground))',
        },
        card: {
          DEFAULT: 'hsl(var(--card))',
          foreground: 'hsl(var(--card-foreground))',
        },
        ec: {
          // Brand blue LOCKED to lightened prototype values (docs/design/DESIGN-SYSTEM.md §1).
          blue: '#4D8DF6',
          blueDeep: '#3674E8',
          blueInk: '#2C5BD8',
          sky: '#EFF6FF',
          skyDeep: '#DCEAFE',
          bg: '#F8FAFC',
          line: '#E2E8F0',
          ink: '#0F172A',
          ink60: '#64748B',
          ink40: '#94A3B8',
          success: '#10B981',
          successBg: '#DCFCE7',
          successTx: '#166534',
          bookedBg: '#DBEAFE',
          bookedTx: '#1D4ED8',
          warning: '#F59E0B',
          warnBg: '#FFFBEB',
          danger: '#EF4444',
          dangerBg: '#FEF2F2',
          dangerTx: '#B91C1C', // red text on dangerBg (papers urgency chips)
          wa: '#25D366',
          waDeep: '#1FA855',
          amberTx: '#B45309', // trial-banner subtitle (DESIGN-SYSTEM §1)
          disabled: '#CBD5E1', // disabled primary-button fill (slate-300, no shadow)
        },
      },
      boxShadow: {
        'ec-card': '0 1px 3px rgba(15,23,42,0.08)',
        'ec-float': '0 8px 24px rgba(15,23,42,0.12)',
        'ec-blue': '0 2px 8px rgba(37,99,235,0.3)',
      },
      borderRadius: {
        lg: 'var(--radius)',
        md: 'calc(var(--radius) - 2px)',
        sm: 'calc(var(--radius) - 4px)',
        'ec-card': '16px',
        'ec-chip': '999px',
      },
      keyframes: {
        // Success badge: circle pops in with a slight overshoot, then the tick draws.
        'ec-shimmer': { '0%': { backgroundPosition: '200% 0' }, '100%': { backgroundPosition: '-200% 0' } },
        'ec-fade': { from: { opacity: '0' }, to: { opacity: '1' } },
        // Disha tour: the ring around the button she's explaining breathes.
        'ec-glow': { '0%,100%': { boxShadow: '0 0 0 3px #4D8DF6, 0 0 14px 4px rgba(77,141,246,0.55)' }, '50%': { boxShadow: '0 0 0 3px #4D8DF6, 0 0 26px 10px rgba(77,141,246,0.85)' } },
        'ec-pop': {
          '0%': { transform: 'scale(0)', opacity: '0' },
          '60%': { transform: 'scale(1.1)' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        'ec-draw': {
          '0%': { strokeDashoffset: '1' },
          '100%': { strokeDashoffset: '0' },
        },
        // Celebration ripple: a ring expands out of the badge and fades as the tick draws.
        // 24 h pass chip (Phase 39): a light sweep across the offer chip, a soft beat in the last 30 min.
        'ec-shine': { '0%': { backgroundPosition: '130% 0' }, '55%, 100%': { backgroundPosition: '-130% 0' } },
        'ec-beat': { '0%, 100%': { transform: 'scale(1)' }, '50%': { transform: 'scale(1.12)' } },
        // Refer & Earn reward: confetti bits fall + spin from the top of the screen.
        'ec-confetti': { '0%': { transform: 'translateY(-10vh) rotate(0)', opacity: '1' }, '100%': { transform: 'translateY(105vh) rotate(540deg)', opacity: '0.6' } },
        'ec-ring': {
          '0%': { transform: 'scale(0.7)', opacity: '0.55' },
          '100%': { transform: 'scale(1.65)', opacity: '0' },
        },
        // Full-cover overlay screens slide in from the right (design-spec §6.12).
        'ec-slide-in': {
          '0%': { transform: 'translateX(100%)' },
          '100%': { transform: 'translateX(0)' },
        },
        // Subtle drill-down page entrance: short fade + small rise (feels natural, not
        // a forced full-width slide). No fill-mode → ends at transform:none.
        'ec-page-rise': {
          '0%': { opacity: '0', transform: 'translateY(8px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        // Group chat opens WhatsApp-like: a short slide from the right with a fade.
        'ec-thread-in': {
          '0%': { opacity: '0', transform: 'translateX(28px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        // Bottom-sheet entrance: scrim fades in, panel slides up from below.
        'ec-scrim-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        'ec-sheet-up': {
          '0%': { transform: 'translateY(100%)' },
          '100%': { transform: 'translateY(0)' },
        },
        // Bottom-sheet exit: scrim fades out, panel slides back down.
        'ec-scrim-out': {
          '0%': { opacity: '1' },
          '100%': { opacity: '0' },
        },
        'ec-sheet-down': {
          '0%': { transform: 'translateY(0)' },
          '100%': { transform: 'translateY(100%)' },
        },
        // Centered dialog variant: small scale + fade (contact popup).
        'ec-dialog-in': {
          '0%': { transform: 'scale(0.94)', opacity: '0' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        'ec-dialog-out': {
          '0%': { transform: 'scale(1)', opacity: '1' },
          '100%': { transform: 'scale(0.96)', opacity: '0' },
        },
      },
      animation: {
        'ec-shimmer': 'ec-shimmer 1.4s linear infinite',
        'ec-fade': 'ec-fade 0.22s ease-out backwards',
        'ec-glow': 'ec-glow 1.6s ease-in-out infinite',
        'ec-pop': 'ec-pop 0.45s cubic-bezier(0.16,1,0.3,1) both',
        'ec-draw': 'ec-draw 0.4s ease-out 0.28s both',
        'ec-ring': 'ec-ring 0.7s ease-out 0.3s both',
        // Staggered success-screen content: same rise as ec-page-rise but with `both`
        // fill so delayed items start hidden (pair with an inline animationDelay).
        'ec-rise': 'ec-page-rise 0.4s cubic-bezier(0.16,1,0.3,1) both',
        'ec-slide-in': 'ec-slide-in 0.22s ease both',
        'ec-thread-in': 'ec-thread-in 0.24s cubic-bezier(0.16,1,0.3,1) backwards',
        'ec-scrim-in': 'ec-scrim-in 0.2s ease-out both',
        // Soft overshoot easing so the panel settles naturally, not a hard stop.
        'ec-sheet-up': 'ec-sheet-up 0.28s cubic-bezier(0.16,1,0.3,1) both',
        'ec-scrim-out': 'ec-scrim-out 0.2s ease-in both',
        'ec-sheet-down': 'ec-sheet-down 0.24s cubic-bezier(0.4,0,1,1) both',
        'ec-dialog-in': 'ec-dialog-in 0.22s cubic-bezier(0.16,1,0.3,1) both',
        'ec-dialog-out': 'ec-dialog-out 0.16s ease-in both',
        // In-flow page entrance (no fill-mode, so it ends at transform:none and never
        // becomes a containing block for fixed-position sheets/overlays inside the page).
        'ec-page-rise': 'ec-page-rise 0.2s ease-out',
        'ec-shine': 'ec-shine 3.2s ease-in-out infinite',
        'ec-beat': 'ec-beat 1.2s ease-in-out infinite',
        'ec-confetti': 'ec-confetti 1.8s cubic-bezier(0.3,0.6,0.5,1) both',
      },
    },
  },
  plugins: [require('tailwindcss-animate'), require('@tailwindcss/typography')],
}
