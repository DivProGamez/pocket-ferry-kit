/**
 * Original vector artwork for Pocket Ferry Kit (Opus). Drawn for this project;
 * no pixels are taken from the reference mockups. Every colour is a CSS token
 * (`--ill-*`), so the same scene renders as the aurora-lit Neon Maritime night
 * or the ice-blue Coastal morning without separate assets.
 */

import { useId } from 'react';

/** Brand mark: ferry on a wave with a QR-style corner glyph (decorative, not a code). */
export function Logo({ size = 44, title }: { size?: number; title?: string | undefined }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role={title ? 'img' : 'presentation'} aria-hidden={title ? undefined : true}>
      {title ? <title>{title}</title> : null}
      <defs>
        <linearGradient id={`${id}w`} x1="0" x2="1">
          <stop offset="0" stopColor="var(--accent)" />
          <stop offset="1" stopColor="var(--accent-2)" />
        </linearGradient>
      </defs>
      <rect x="40" y="4" width="8" height="8" rx="1.5" fill="none" stroke="var(--accent)" strokeWidth="2.4" />
      <rect x="52" y="4" width="8" height="8" rx="1.5" fill="none" stroke="var(--accent)" strokeWidth="2.4" />
      <rect x="40" y="16" width="8" height="8" rx="1.5" fill="none" stroke="var(--accent)" strokeWidth="2.4" />
      <rect x="53.5" y="17.5" width="5" height="5" rx="1" fill="var(--accent)" />
      <path d="M14 33h9l3-6h12l2 6h7l-4 9H12z" fill="var(--text)" />
      <rect x="27" y="29" width="3" height="3" rx=".6" fill="var(--bg)" />
      <rect x="32" y="29" width="3" height="3" rx=".6" fill="var(--bg)" />
      <path d="M26 27v-5h3v5" fill="var(--text)" />
      <path d="M4 46c8-6 16 6 26 0s18-6 30 0c-8 9-22 12-34 9C16 53 9 50 4 46z" fill={`url(#${id}w)`} />
    </svg>
  );
}

export function Wordmark({ appName }: { appName?: string | undefined }) {
  return (
    <span className="pf-brand-text">
      <span className="pf-brand-name">
        Pocket <em>Ferry</em> Kit
      </span>
      {appName ? <span className="pf-brand-app">{appName}</span> : null}
    </span>
  );
}

/**
 * Landscape scene: sky, aurora (dark only via opacity token), mountains, sea,
 * lighthouse on a headland and a ferry. `focus` shifts the ferry so copy can
 * sit on the left of wide heroes.
 */
export function HeroScene({ variant = 'hero' }: { variant?: 'hero' | 'splash' | 'banner' }) {
  const id = useId().replace(/:/g, '');
  const ferryX = variant === 'splash' ? 690 : 720;
  // The splash is a full 16:9 screen: same scene, taller sky, landscape moved down.
  const H = variant === 'splash' ? 675 : 420;
  const dy = H - 420;
  return (
    <svg viewBox={`0 0 1200 ${H}`} preserveAspectRatio={variant === 'banner' ? 'xMaxYMid slice' : 'xMidYMid slice'} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--ill-sky-top)" />
          <stop offset="0.6" stopColor="var(--ill-sky-mid)" />
          <stop offset="1" stopColor="var(--ill-sky-bottom)" />
        </linearGradient>
        <linearGradient id={`${id}sea`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--ill-sea-top)" />
          <stop offset="1" stopColor="var(--ill-sea-bottom)" />
        </linearGradient>
        <linearGradient id={`${id}aur`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="var(--ill-aurora-1)" stopOpacity="0" />
          <stop offset="0.25" stopColor="var(--ill-aurora-1)" stopOpacity="0.9" />
          <stop offset="0.55" stopColor="var(--ill-aurora-2)" stopOpacity="0.7" />
          <stop offset="0.85" stopColor="var(--ill-aurora-3)" stopOpacity="0.8" />
          <stop offset="1" stopColor="var(--ill-aurora-3)" stopOpacity="0" />
        </linearGradient>
        <filter id={`${id}blur`} x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="22" />
        </filter>
        <filter id={`${id}glow`} x="-100%" y="-100%" width="300%" height="300%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
        <radialGradient id={`${id}lamp`}>
          <stop offset="0" stopColor="var(--ill-lamp)" stopOpacity="1" />
          <stop offset="1" stopColor="var(--ill-lamp)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}beam`} x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="var(--ill-lamp)" stopOpacity="0.9" />
          <stop offset="1" stopColor="var(--ill-lamp)" stopOpacity="0" />
        </linearGradient>
      </defs>

      <rect width="1200" height={H} fill={`url(#${id}sky)`} />

      {/* Stars (dark) */}
      <g fill="#ffffff" style={{ opacity: 'var(--ill-star-opacity)' }}>
        {[
          [80, 40], [160, 90], [260, 30], [340, 70], [450, 24], [520, 96], [610, 44], [700, 18], [780, 80], [880, 36],
          [960, 66], [1040, 20], [1120, 58], [1170, 110], [30, 120], [400, 130], [820, 140],
        ].map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 1.6 : 1} opacity={0.5 + (i % 4) * 0.12} />
        ))}
      </g>

      {/* Aurora ribbons (dark) */}
      <g style={{ opacity: 'var(--ill-aurora-opacity)' }} filter={`url(#${id}blur)`}>
        <path d="M-40 150 C 180 40, 360 210, 560 110 S 900 10, 1240 120 L 1240 170 C 900 70, 760 200, 560 170 S 160 120, -40 210 Z" fill={`url(#${id}aur)`} />
        <path d="M120 60 C 300 0, 420 120, 640 60 S 980 -10, 1200 40 L 1200 70 C 980 30, 820 110, 640 100 S 300 50, 120 110 Z" fill={`url(#${id}aur)`} opacity="0.55" />
      </g>

      {/* Clouds (light) */}
      <g fill="#ffffff" style={{ opacity: 'var(--ill-cloud-opacity)' }}>
        <ellipse cx="180" cy="70" rx="120" ry="22" opacity="0.8" />
        <ellipse cx="260" cy="58" rx="80" ry="18" opacity="0.7" />
        <ellipse cx="760" cy="52" rx="150" ry="20" opacity="0.65" />
        <ellipse cx="1050" cy="90" rx="110" ry="16" opacity="0.6" />
      </g>

      <g transform={`translate(0 ${dy})`}>
      {/* Mountains */}
      <path d="M0 250 L120 190 L210 225 L330 150 L450 220 L560 175 L700 238 L820 168 L940 214 L1060 160 L1200 220 L1200 300 L0 300 Z" fill="var(--ill-mount-far)" />
      <path d="M330 150 L300 168 L318 166 L334 176 L350 162 Z M820 168 L798 182 L816 180 L828 190 L842 178 Z M1060 160 L1040 176 L1058 174 L1070 182 L1082 172 Z" fill="var(--ill-snow)" opacity="0.9" />
      <path d="M0 270 L90 236 L190 262 L300 214 L420 266 L540 232 L650 268 L760 240 L900 272 L1010 236 L1200 268 L1200 310 L0 310 Z" fill="var(--ill-mount-mid)" />
      <path d="M0 292 L140 270 L260 290 L380 266 L520 294 L640 280 L800 296 L960 276 L1200 296 L1200 318 L0 318 Z" fill="var(--ill-mount-near)" />

      {/* Sea */}
      <rect y="300" width="1200" height="120" fill={`url(#${id}sea)`} />
      <g stroke="var(--ill-sea-glint)" strokeLinecap="round" opacity="0.35">
        <path d="M60 330h80M220 352h120M420 338h60M560 372h140M840 344h90M980 386h120M120 400h90M640 404h70" strokeWidth="2" />
      </g>

      {/* Headland + lighthouse */}
      <path d="M980 312 C 1020 270, 1080 262, 1130 276 C 1170 286, 1200 300, 1200 312 Z" fill="var(--ill-rock)" />
      <g transform="translate(1080 196)">
        <path d="M-14 82 L-9 10 L9 10 L14 82 Z" fill="var(--ill-lighthouse)" />
        <path d="M-12.6 60 L12.6 60 L13.4 70 L-13.4 70 Z M-10.7 32 L10.7 32 L11.4 42 L-11.4 42 Z" fill="var(--ill-lighthouse-band)" />
        <rect x="-11" y="0" width="22" height="10" rx="2" fill="var(--ill-funnel)" />
        <rect x="-7" y="-10" width="14" height="10" rx="2" fill="var(--ill-lamp)" />
        <path d="M-10 -10 L0 -20 L10 -10 Z" fill="var(--ill-funnel)" />
        <circle cx="0" cy="-5" r="34" fill={`url(#${id}lamp)`} style={{ opacity: 'calc(var(--ill-beam-opacity) * 2)' }} />
        <path d="M0 -6 L-420 -60 L-420 30 Z" fill={`url(#${id}beam)`} style={{ opacity: 'var(--ill-beam-opacity)' }} />
      </g>

      {/* Ferry */}
      <g transform={`translate(${ferryX} 238)`}>
        <ellipse cx="150" cy="92" rx="190" ry="10" fill="var(--ill-wake)" opacity="0.25" />
        <path d="M-60 92 C 0 84, 40 98, 90 90" stroke="var(--ill-wake)" strokeWidth="3" fill="none" opacity="0.5" strokeLinecap="round" />
        {/* hull */}
        <path d="M10 58 L300 58 L282 92 L36 92 Z" fill="var(--ill-hull)" />
        <path d="M14 66 L297 66 L294 72 L18 72 Z" fill="var(--ill-hull-stripe)" />
        {/* decks */}
        <path d="M54 58 L58 30 L256 30 L270 58 Z" fill="var(--ill-cabin)" />
        <path d="M92 30 L98 8 L214 8 L228 30 Z" fill="var(--ill-cabin)" />
        <rect x="132" y="-14" width="18" height="22" rx="3" fill="var(--ill-funnel)" />
        <rect x="128" y="-20" width="26" height="7" rx="2" fill="var(--ill-hull-stripe)" />
        <path d="M200 8 L200 -22 M190 -14 L210 -14" stroke="var(--ill-funnel)" strokeWidth="3" strokeLinecap="round" />
        {/* windows */}
        <g fill="var(--ill-window)">
          {Array.from({ length: 9 }, (_, i) => (
            <rect key={`l${i}`} x={70 + i * 20} y="38" width="12" height="9" rx="2" />
          ))}
          {Array.from({ length: 5 }, (_, i) => (
            <rect key={`u${i}`} x={108 + i * 20} y="14" width="12" height="8" rx="2" />
          ))}
        </g>
        <g fill="var(--ill-window)" filter={`url(#${id}glow)`} style={{ opacity: 'var(--ill-window-glow)' }}>
          <rect x="68" y="36" width="190" height="13" rx="4" />
          <rect x="106" y="12" width="102" height="12" rx="4" />
        </g>
      </g>
      </g>
    </svg>
  );
}

/** Empty-state art: open toolbox with wrench & screwdriver (neon in dark, soft in light). */
export function ToolboxArt() {
  return (
    <svg viewBox="0 0 240 200" className="pf-empty-art" aria-hidden="true">
      <defs>
        <linearGradient id="pf-box" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="var(--accent)" stopOpacity="0.35" />
          <stop offset="1" stopColor="var(--accent-2)" stopOpacity="0.45" />
        </linearGradient>
      </defs>
      <ellipse cx="120" cy="182" rx="86" ry="10" fill="var(--accent)" opacity="0.12" />
      <path d="M95 30 l18 10 -40 70 -10 -6z" fill="var(--accent)" opacity="0.85" />
      <circle cx="98" cy="30" r="14" fill="none" stroke="var(--accent)" strokeWidth="9" opacity="0.85" />
      <path d="M150 20 l10 6 -38 74 -10 -6z" fill="var(--accent-2)" opacity="0.9" />
      <path d="M40 92 L120 72 L200 92 L120 112 Z" fill="url(#pf-box)" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M40 92 L40 150 L120 172 L120 112 Z" fill="var(--surface-strong)" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M200 92 L200 150 L120 172 L120 112 Z" fill="var(--surface)" stroke="var(--accent-2)" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M40 92 L18 112 L98 134 L120 112 Z M200 92 L222 112 L142 134 L120 112 Z" fill="var(--surface-glass)" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" />
    </svg>
  );
}

/** Notebook art for Field Notes empty states. */
export function NotebookArt() {
  return (
    <svg viewBox="0 0 240 200" className="pf-empty-art" aria-hidden="true">
      <ellipse cx="120" cy="184" rx="80" ry="9" fill="var(--accent)" opacity="0.12" />
      <rect x="62" y="24" width="120" height="150" rx="14" fill="var(--surface-strong)" stroke="var(--accent)" strokeWidth="3" />
      {[50, 74, 98, 122].map((y) => (
        <rect key={y} x="84" y={y} width={y === 122 ? 50 : 76} height="8" rx="4" fill="var(--accent)" opacity="0.55" />
      ))}
      {[40, 70, 100, 130, 160].map((y) => (
        <circle key={y} cx="62" cy={y} r="6" fill="var(--surface)" stroke="var(--accent-2)" strokeWidth="3" />
      ))}
      <path d="M170 120 l30 -46 12 8 -30 46 -16 8z" fill="var(--accent-2)" opacity="0.9" />
    </svg>
  );
}

/** Two devices exchanging data (QR Transfer landing). */
export function TransferArt() {
  return (
    <svg viewBox="0 0 360 200" aria-hidden="true" style={{ width: '100%', maxWidth: 420 }}>
      <g fill="none" strokeWidth="4" strokeLinejoin="round">
        <rect x="30" y="20" width="96" height="164" rx="16" stroke="var(--accent-2)" fill="var(--accent-2-soft)" />
        <rect x="234" y="20" width="96" height="164" rx="16" stroke="var(--accent)" fill="var(--accent-soft)" />
      </g>
      <rect x="66" y="30" width="24" height="5" rx="2.5" fill="var(--accent-2)" />
      <rect x="270" y="30" width="24" height="5" rx="2.5" fill="var(--accent)" />
      {/* camera framing on the left device */}
      <path d="M56 78v-14h14M100 64h14v14M114 122v14h-14M70 136H56v-14" stroke="var(--accent-2)" strokeWidth="4" fill="none" strokeLinecap="round" />
      {/* decorative grid glyph on the right device (not a scannable code) */}
      <g fill="var(--accent)">
        <rect x="256" y="68" width="18" height="18" rx="3" />
        <rect x="286" y="68" width="18" height="18" rx="3" />
        <rect x="256" y="98" width="18" height="18" rx="3" />
        <rect x="290" y="102" width="10" height="10" rx="2" />
        <rect x="256" y="128" width="48" height="6" rx="3" opacity="0.6" />
      </g>
      <g stroke="var(--text)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity="0.85">
        <path d="M150 84h60m-14 -14l14 14 -14 14" />
        <path d="M210 124h-60m14 14l-14 -14 14 -14" />
      </g>
    </svg>
  );
}

/** Conflict art: two documents with crossing arrows. */
export function ConflictArt({ size = 120 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.8} viewBox="0 0 150 120" aria-hidden="true">
      <rect x="22" y="22" width="56" height="74" rx="8" fill="var(--surface-strong)" stroke="var(--accent)" strokeWidth="3.5" />
      <rect x="44" y="8" width="56" height="74" rx="8" fill="var(--surface)" stroke="var(--accent)" strokeWidth="3.5" />
      {[28, 40, 52].map((y) => (
        <rect key={y} x="54" y={y} width="36" height="5" rx="2.5" fill="var(--accent)" opacity="0.7" />
      ))}
      <g stroke="var(--warning)" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M92 78h40m-10 -10l10 10 -10 10" />
        <path d="M132 100H92m10 10l-10 -10 10 -10" />
      </g>
    </svg>
  );
}

/** Glossy 3-D cube (Tool Library card). Neon-lit in dark, soft teal in light. */
export function CubeArt() {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 160 140" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}t`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--art-cube-top-1)" />
          <stop offset="1" stopColor="var(--art-cube-top-2)" />
        </linearGradient>
        <linearGradient id={`${id}l`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--art-cube-left-1)" />
          <stop offset="1" stopColor="var(--art-cube-left-2)" />
        </linearGradient>
        <linearGradient id={`${id}r`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--art-cube-right-1)" />
          <stop offset="1" stopColor="var(--art-cube-right-2)" />
        </linearGradient>
        <radialGradient id={`${id}g`}>
          <stop offset="0" stopColor="var(--accent)" stopOpacity="0.45" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="80" cy="126" rx="62" ry="10" fill={`url(#${id}g)`} />
      <path d="M80 14 L138 42 L80 70 L22 42 Z" fill={`url(#${id}t)`} />
      <path d="M22 42 L80 70 L80 128 L22 100 Z" fill={`url(#${id}l)`} />
      <path d="M138 42 L80 70 L80 128 L138 100 Z" fill={`url(#${id}r)`} />
      <path d="M80 14 L138 42 L80 70 L22 42 Z M80 70 L80 128" fill="none" stroke="var(--art-cube-edge)" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M30 46 L80 70" stroke="#ffffff" strokeOpacity="0.35" strokeWidth="1.2" />
    </svg>
  );
}

/** Notepad with pencil (Field Notes card). */
export function NotepadArt() {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 160 140" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}p`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="var(--art-pad-1)" />
          <stop offset="1" stopColor="var(--art-pad-2)" />
        </linearGradient>
        <linearGradient id={`${id}c`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="var(--accent-2)" />
          <stop offset="1" stopColor="var(--accent)" />
        </linearGradient>
      </defs>
      <g transform="rotate(-14 70 72)">
        <rect x="26" y="20" width="84" height="104" rx="10" fill={`url(#${id}p)`} stroke="var(--art-pad-edge)" strokeWidth="1.5" />
        {[40, 54, 68, 82, 96].map((y) => (
          <rect key={y} x="40" y={y} width={y === 96 ? 34 : 56} height="4" rx="2" fill="var(--art-pad-line)" />
        ))}
        {[34, 50, 66, 82, 98].map((x) => (
          <rect key={x} x={x} y="13" width="5" height="14" rx="2.5" fill="var(--art-pad-ring)" />
        ))}
      </g>
      <g transform="rotate(38 118 78)">
        <rect x="112" y="18" width="12" height="92" rx="3" fill={`url(#${id}c)`} />
        <path d="M112 110 L118 126 L124 110 Z" fill="var(--art-pad-1)" />
        <rect x="112" y="14" width="12" height="8" rx="2" fill="var(--art-pad-ring)" />
      </g>
    </svg>
  );
}

/** Small lighthouse-on-headland scene for the bottom of the sidebar. */
export function LighthouseArt() {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 240 110" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--ill-sea-top)" stopOpacity="0" />
          <stop offset="1" stopColor="var(--ill-sea-top)" />
        </linearGradient>
        <radialGradient id={`${id}l`}>
          <stop offset="0" stopColor="var(--ill-lamp)" stopOpacity="0.9" />
          <stop offset="1" stopColor="var(--ill-lamp)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="240" height="110" fill={`url(#${id}s)`} />
      <path d="M0 74 C 30 60, 60 58, 96 70 S 170 64, 240 76 L240 110 L0 110 Z" fill="var(--ill-mount-mid)" opacity="0.8" />
      <path d="M20 86 C 46 70, 80 66, 110 78 L 110 110 L 20 110 Z" fill="var(--ill-mount-near)" />
      <g transform="translate(62 38)">
        <circle cx="0" cy="0" r="22" fill={`url(#${id}l)`} style={{ opacity: 'calc(var(--ill-beam-opacity) * 2.4)' }} />
        <path d="M-6 40 L-4 6 L4 6 L6 40 Z" fill="var(--ill-lighthouse)" />
        <rect x="-5" y="16" width="10" height="5" fill="var(--ill-lighthouse-band)" />
        <rect x="-5" y="28" width="10" height="5" fill="var(--ill-lighthouse-band)" />
        <rect x="-4" y="-2" width="8" height="8" rx="1.5" fill="var(--ill-lamp)" />
        <path d="M-6 -2 L0 -8 L6 -2 Z" fill="var(--ill-funnel)" />
      </g>
      <path d="M0 96 C 60 90, 120 102, 240 92 L240 110 L0 110 Z" fill="var(--ill-sea-bottom)" opacity="0.9" />
      <g stroke="var(--ill-sea-glint)" strokeOpacity="0.35" strokeLinecap="round">
        <path d="M130 100h40M30 104h30M180 106h36" strokeWidth="1.5" />
      </g>
    </svg>
  );
}
