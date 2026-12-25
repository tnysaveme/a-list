/** A ring that turns while its arc grows and shrinks. The words belong in a nearby live region. */
export function Spinner({ className = '', size = 16 }: { className?: string; size?: number }) {
  return (
    <span
      className={`spinner ${className}`.trim()}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 20 20" fill="none" strokeWidth="2.25">
        <circle className="spinner-track" cx="10" cy="10" r="8" />
        <circle className="spinner-arc" cx="10" cy="10" r="8" pathLength="100" />
      </svg>
    </span>
  );
}
