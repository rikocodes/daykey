/** The Daykey mark: a D whose counter is a keyframe. Geometry matches brand/dailies-symbol.svg. */
export function LogoMark({ size = 16 }: { size?: number }) {
  return (
    <svg className="logo-mark" width={size} height={size} viewBox="52 48 152 160" aria-hidden>
      <path fill="var(--accent)" d="M125 90L163 128L125 166L87 128Z" />
      <path fill="currentColor" fillRule="evenodd" d="M52 48H124A80 80 0 0 1 124 208H52Z M125 91L162 128L125 165L88 128Z" />
    </svg>
  )
}
