// The play page when there is no game to join: the server is stopped, or Frag16 Server didn't answer. Looks like the
// game screen's end window.
import { LogoIcon } from "@/components/Icons";
import type { GameExit } from "@/components/game/GameScreen";
import css from "./Offline.module.scss";

export function Offline({ message, exit }: { message: string; exit: GameExit }) {
  return (
    <main className={css.offline}>
      <section className="win raised" aria-labelledby="offline-title">
        <div className="win-title" id="offline-title">
          <LogoIcon />
          Nothing to join yet
        </div>
        <div className="win-body">
          <p className="note" role="status">
            {message}
          </p>
          <div className="form">
            <div className="row">
              <a className="btn" href={exit.href}>
                {exit.label}
              </a>
              <button type="button" className="btn primary" onClick={() => window.location.reload()}>
                Try again
              </button>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
