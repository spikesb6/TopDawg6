export function BrandMark({ light = false }: { light?: boolean }) {
  return (
    <div className="brand-mark" style={light ? undefined : { color: 'inherit' }}>
      <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <path
          d="M4 26V12L16 4L28 12V26"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M11 26V17H21V26" stroke="currentColor" strokeWidth="1.6" />
        <path d="M4 12H28" stroke="currentColor" strokeWidth="1.6" />
      </svg>
      <span>Portico</span>
    </div>
  )
}
