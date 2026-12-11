import type { ReactNode, SVGProps } from 'react'

function icon(paths: ReactNode) {
  return function Icon(props: SVGProps<SVGSVGElement>) {
    return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths}</svg>
  }
}

export const Bolt = icon(<path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12l1-8Z" />)
export const Dumbbell = icon(<path d="M6.5 7v10M3.5 9.5v5M17.5 7v10M20.5 9.5v5M6.5 12h11" />)
export const Gamepad = icon(<>
  <rect x="2.5" y="6.5" width="19" height="11" rx="5.5" />
  <path d="M7.5 10.5v3M6 12h3" />
  <circle cx="15.5" cy="11" r=".6" fill="currentColor" />
  <circle cx="17.5" cy="13" r=".6" fill="currentColor" />
</>)
export const User = icon(<><circle cx="12" cy="8" r="4" /><path d="M4.5 20c1.4-3.4 4.2-5 7.5-5s6.1 1.6 7.5 5" /></>)
export const ArrowLeft = icon(<path d="M19 12H5M11 6l-6 6 6 6" />)
export const ArrowRight = icon(<path d="M5 12h14M13 6l6 6-6 6" />)
export const Close = icon(<path d="M6 6l12 12M18 6 6 18" />)
export const Check = icon(<path d="m5 12.5 4.5 4.5L19 7.5" />)
export const Mail = icon(<><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 7.5 8 5.5 8-5.5" /></>)
export const Camera = icon(<>
  <path d="M4 8h3l1.5-2h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" />
  <circle cx="12" cy="13" r="3.5" />
</>)
export const Flip = icon(<path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4" />)
export const Trophy = icon(<path d="M8 4h8v5a4 4 0 0 1-8 0V4ZM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8M9.5 17h5" />)
export const Flame = icon(<path d="M12 21c-3.9 0-7-2.8-7-6.6 0-2.6 1.6-4.4 3-5.8.3 1.6 1.2 2.7 2.3 3.1-.4-3.3 1-6.4 3.7-8.7.3 2.6 1.6 4.3 3.2 5.9 1.4 1.4 1.8 3 1.8 4.6 0 3.7-3.1 7.5-7 7.5Z" />)
export const Crown = icon(<><path d="M4 17 3 7.5l5 3.5 4-6 4 6 5-3.5-1 9.5H4Z" /><path d="M4 20h16" /></>)
export const Robot = icon(<>
  <rect x="5" y="8" width="14" height="11" rx="3.5" />
  <path d="M12 4.5V8M9.5 13v.5M14.5 13v.5M9.5 16.2h5" />
  <circle cx="12" cy="3.5" r="1" />
</>)
export const Users = icon(<>
  <circle cx="9" cy="8" r="3.5" />
  <path d="M2.5 19c1-3 3.5-4.5 6.5-4.5s5.5 1.5 6.5 4.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.6c1.7.6 2.9 2 3.5 4.4" />
</>)
export const Copy = icon(<>
  <rect x="8" y="8" width="12" height="12" rx="2.5" />
  <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
</>)
export const Share = icon(<path d="M12 15V3.5M7.5 8 12 3.5 16.5 8M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />)
export const LogOut = icon(<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10" />)
export const Trash = icon(<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />)
export const ChevronRight = icon(<path d="m9 6 6 6-6 6" />)
export const Key = icon(<><circle cx="8" cy="15" r="4" /><path d="m11 12 8.5-8.5M16.5 6.5l3 3M14.5 8.5l2 2" /></>)
export const Pencil = icon(<path d="M4 20h4L19 9l-4-4L4 16v4ZM13.5 6.5l4 4" />)
export const Play = icon(<path d="M8 5.5v13l11-6.5-11-6.5Z" />)
export const Shield = icon(<path d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6l-7-3Z" />)
export const Save = icon(<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" />)
export const Heart = icon(<path d="M12 20s-7.5-4.4-7.5-10.1A4.4 4.4 0 0 1 12 7.3a4.4 4.4 0 0 1 7.5 2.6C19.5 15.6 12 20 12 20Z" />)
export const Info = icon(<><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 8h.01" /></>)
export const Medal = icon(<><circle cx="12" cy="15" r="5" /><path d="M8.5 11 6 3h4l2 5 2-5h4l-2.5 8" /></>)

export function GoogleLogo(props: SVGProps<SVGSVGElement>) {
  return <svg viewBox="0 0 48 48" aria-hidden="true" {...props}>
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5Z" />
    <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7Z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44Z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5Z" />
  </svg>
}
export const Plus = icon(<path d="M12 5v14M5 12h14" />)
export const Photo = icon(<><rect x="3.5" y="5" width="17" height="14" rx="3" /><circle cx="9" cy="10" r="1.8" /><path d="m4.5 17 5-5 4 4 2.5-2.5 4 4" /></>)
