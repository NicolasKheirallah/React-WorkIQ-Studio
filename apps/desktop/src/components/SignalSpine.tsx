/**
 * Small brand glyph for measured execution: three connected nodes taken from the
 * Work IQ mark. Used only where the product shows client-observed flow.
 */
export function SignalSpine({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={Math.round((size * 12) / 24)}
      viewBox="0 0 24 12"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M2 6h7l5-4 8 8"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="2" cy="6" r="1.7" fill="currentColor" />
      <circle cx="9" cy="6" r="1.7" fill="currentColor" />
      <circle cx="22" cy="10" r="1.7" fill="currentColor" />
    </svg>
  );
}
