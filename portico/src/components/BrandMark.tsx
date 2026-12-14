export function BrandMark({ light = false }: { light?: boolean }) {
  return (
    <div className="brand-mark" style={light ? undefined : { color: 'inherit' }}>
      <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <path
          d="M3.5 26.5V11.8L16 3.8L28.5 11.8V26.5"
          stroke="currentColor"
          strokeWidth="1.55"
          strokeLinejoin="round"
        />
        <path
          d="M11 26.5V16.2H21V26.5"
          stroke="currentColor"
          strokeWidth="1.55"
          strokeLinejoin="round"
        />
        <path d="M3.5 11.8H28.5" stroke="currentColor" strokeWidth="1.55" />
        <path
          d="M16 3.8V8.2"
          stroke="currentColor"
          strokeWidth="1.55"
          strokeLinecap="round"
          opacity="0.55"
        />
      </svg>
      <span>Portico</span>
    </div>
  )
}
