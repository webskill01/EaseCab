/**
 * EaseCab helper girl (Phase 40). Flat vector bust in a 200×200 badge.
 * Source of truth for the design: Remotion/motion-graphics/src/easecab-mascot/SupportDidi.tsx.
 * Decorative: the button around it carries the accessible label.
 *
 * @param {{ size?: number, mouthOpen?: number, blink?: number, waveDeg?: number }} props
 *   mouthOpen 0–1 (talking), blink 0–1, waveDeg shows the waving hand when set.
 */
const C = Object.freeze({
  blue: '#4D8DF6',
  navy: '#1E4FB8',
  sky: '#EAF2FE',
  skin: '#D9A07A',
  skinShade: '#C4875F',
  hair: '#2B1B17',
  headset: '#2F3542',
  lip: '#C9566A',
  mouth: '#5E1A1A',
  tongue: '#E07A7A',
  blush: '#E8826E',
  taxi: '#FFC727',
})

export function HelperAvatar({ size = 32, mouthOpen = 0, blink = 0, waveDeg }) {
  const eyeRy = 5 * (1 - 0.9 * blink)
  const mo = Math.max(0, Math.min(1, mouthOpen))
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="helper-badge">
          <circle cx="100" cy="100" r="100" />
        </clipPath>
      </defs>
      <g clipPath="url(#helper-badge)">
        <circle cx="100" cy="100" r="100" fill={C.sky} />
        <path d="M60 104 C54 58 78 36 100 36 C122 36 146 58 140 104 L146 150 C134 158 122 156 116 146 L84 146 C78 156 66 158 54 150 Z" fill={C.hair} />
        <path d="M89 120 L111 120 L112 146 L100 162 L88 146 Z" fill={C.skinShade} />
        <path d="M30 200 C32 162 58 142 88 142 L100 160 L112 142 C142 142 168 162 170 200 Z" fill={C.navy} />
        <path d="M88 142 L100 160 L92 168 L80 146 Z" fill={C.blue} />
        <path d="M112 142 L100 160 L108 168 L120 146 Z" fill={C.blue} />
        <g transform="translate(102 170)">
          <rect width="28" height="17" rx="3" fill={C.taxi} />
          <rect x="3" y="11" width="4" height="3" fill="#1d1d1d" />
          <rect x="11" y="11" width="4" height="3" fill="#1d1d1d" />
          <rect x="19" y="11" width="4" height="3" fill="#1d1d1d" />
          <rect x="4" y="3" width="20" height="4" rx="2" fill="#fff" opacity="0.85" />
        </g>
        <ellipse cx="66" cy="94" rx="6" ry="9" fill={C.skinShade} />
        <ellipse cx="134" cy="94" rx="6" ry="9" fill={C.skinShade} />
        <circle cx="134" cy="106" r="2.6" fill={C.taxi} />
        <ellipse cx="100" cy="90" rx="34" ry="39" fill={C.skin} />
        <path d="M64 94 C60 62 80 44 102 44 C126 44 142 62 136 92 C130 76 118 66 104 64 C96 72 80 78 64 88 Z" fill={C.hair} />
        <rect x="116" y="56" width="14" height="5" rx="2.5" fill={C.blue} transform="rotate(28 123 58.5)" />
        <path d="M80 81 Q86 76.5 92 79" stroke={C.hair} strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <path d="M108 79 Q114 76.5 120 81" stroke={C.hair} strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <ellipse cx="86" cy="92" rx="4.2" ry={eyeRy} fill={C.hair} />
        <ellipse cx="114" cy="92" rx="4.2" ry={eyeRy} fill={C.hair} />
        {blink < 0.5 && (
          <>
            <path d="M81.5 89 L78.5 86.5" stroke={C.hair} strokeWidth="1.8" strokeLinecap="round" />
            <path d="M118.5 89 L121.5 86.5" stroke={C.hair} strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="87.6" cy="90" r="1.4" fill="#fff" />
            <circle cx="115.6" cy="90" r="1.4" fill="#fff" />
          </>
        )}
        <path d="M100 97 Q97 104 99 106 Q101 107 103 106" stroke={C.skinShade} strokeWidth="2" fill="none" strokeLinecap="round" />
        <circle cx="79" cy="106" r="6" fill={C.blush} opacity="0.32" />
        <circle cx="121" cy="106" r="6" fill={C.blush} opacity="0.32" />
        {mo < 0.15 ? (
          <path d="M90 112 Q100 123 110 112 Q100 116 90 112 Z" fill={C.lip} />
        ) : (
          <g>
            <ellipse cx="100" cy={114 + 2 * mo} rx={7 + 2 * mo} ry={2 + 3.5 * mo} fill={C.mouth} />
            <ellipse cx="100" cy={115.5 + 2.5 * mo} rx={4 + mo} ry={1 + mo} fill={C.tongue} />
          </g>
        )}
        <path d="M63 96 C58 50 80 38 100 38 C120 38 142 50 137 96" stroke={C.headset} strokeWidth="6" fill="none" strokeLinecap="round" />
        <rect x="56" y="82" width="15" height="26" rx="6" fill={C.headset} />
        <rect x="129" y="82" width="15" height="26" rx="6" fill={C.headset} />
        <rect x="59" y="86" width="5" height="18" rx="2.5" fill={C.blue} />
        <path d="M64 106 C66 120 76 124 86 120" stroke={C.headset} strokeWidth="3.2" fill="none" strokeLinecap="round" />
        <circle cx="88" cy="119.5" r="4.2" fill={C.blue} />
        {waveDeg !== undefined && (
          <g transform={`translate(150 178) rotate(${waveDeg})`}>
            <rect x="-12" y="-2" width="24" height="44" rx="4" fill={C.navy} />
            <rect x="-12" y="-2" width="24" height="5" rx="2" fill={C.blue} />
            <g fill={C.skin} stroke={C.skinShade} strokeWidth="1.2">
              <rect x="-11" y="-36" width="6" height="20" rx="3" transform="rotate(-9 -8 -18)" />
              <rect x="-5.2" y="-40" width="6" height="24" rx="3" transform="rotate(-3 -2 -18)" />
              <rect x="0.6" y="-39.5" width="6" height="23" rx="3" transform="rotate(3 3.6 -18)" />
              <rect x="6" y="-34" width="5.6" height="18" rx="2.8" transform="rotate(10 9 -18)" />
              <rect x="-15" y="-21" width="6.5" height="16" rx="3.25" transform="rotate(-24 -10 -8)" />
            </g>
            <rect x="-11.5" y="-24" width="23" height="25" rx="9" fill={C.skin} />
            <path d="M-6 -8 Q0 -5 6 -8" stroke={C.skinShade} strokeWidth="1.2" fill="none" strokeLinecap="round" />
          </g>
        )}
      </g>
      <circle cx="100" cy="100" r="98" fill="none" stroke={C.blue} strokeWidth="4" />
    </svg>
  )
}
