"use client";

/** PMDT home screen (Stage 4 G18): station branding block. */
export function HomeScreen() {
  return (
    <section className="pmdt-home-screen dme-pmdt-home-screen" aria-label="Selex ES">
      <div id="dme-home-title" className="pmdt-selex-logo-box">
        <svg className="pmdt-selex-logo-mark" viewBox="0 0 64 40" aria-hidden="true">
          <g fill="none" stroke="#8a9099" strokeWidth="4" strokeLinecap="round">
            <path d="M32 38 L32 6" />
            <path d="M32 38 L14 10" />
            <path d="M32 38 L50 10" />
            <path d="M32 38 L6 24" />
            <path d="M32 38 L58 24" />
          </g>
          <path d="M32 38 L32 14" stroke="#c8102e" strokeWidth="4" strokeLinecap="round" />
        </svg>
        <span className="pmdt-selex-logo-word">Selex ES</span>
        <span className="pmdt-selex-logo-tag">A Finmeccanica Company</span>
      </div>
    </section>
  );
}
