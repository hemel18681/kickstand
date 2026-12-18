/** The Kickstand mark, used by the logo, the favicon and the page loader. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" className="mark">
      <rect x="1" y="1" width="26" height="26" rx="7" fill="var(--accent)" />
      <path d="M9 7v14M9 14l9-7M12 12l7 9" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
