export function ScailLogo({ className = "" }: { className?: string }) {
  return (
    <span className={`scail-logo ${className}`}>
      {/* Existing brand assets; the app intentionally disables image optimization. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="scail-logo-light" src="/lpb/brand/scail-logo.png" width={1232} height={364} alt="Scail" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="scail-logo-dark" src="/lpb/brand/scail-logo-white.png" width={1232} height={364} alt="Scail" />
    </span>
  );
}
