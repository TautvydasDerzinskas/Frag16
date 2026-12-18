import css from "./CsdmTitle.module.scss";

/** Dead Heat's title, with the respawn emblem on the full poster. */
export function CsdmTitle({ compact = false }: { compact?: boolean }) {
  return (
    <div className={css.title} role="img" aria-label="CSDM · Deathmatch">
      {!compact && <CsdmEmblem className={css.loop} />}
      <svg viewBox="0 0 264 80" aria-hidden="true">
        <path d="M58 31H37V18H22V62H37V49H58V70L48 80H10L0 70V10L10 0H48L58 10Z" />
        <path d="M122 25H101V17H86V31H112L122 41V70L112 80H75L65 70V55H86V63H101V48H75L65 38V10L75 0H112L122 10Z" />
        <path
          fillRule="evenodd"
          d="M129 0H176L188 12V68L176 80H129ZM151 18V62H166V18ZM195 80V0H219L229 32 239 0H264V80H244V36L234 66H224L215 36V80Z"
        />
      </svg>
      <strong>Deathmatch</strong>
    </div>
  );
}

export function CsdmEmblem({ className }: { className?: string }) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 64 64" aria-hidden="true">
      <path d="M5 32A27 27 0 0 1 54 16M59 32A27 27 0 0 1 10 48" stroke="currentColor" strokeWidth="5" fill="none" />
      <path d="M43 18 58 22 59 6ZM21 46 6 42 5 58Z" />
      <path
        fillRule="evenodd"
        d="M16 24 24 16H40L48 24V37L41 40V48H36V42H34V48H30V42H28V48H23V40L16 37ZM21 26V33L25 35 30 33V30ZM43 26 34 30V33L39 35 43 33ZM32 35 29 40H35Z"
      />
    </svg>
  );
}
