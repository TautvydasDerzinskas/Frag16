import { type Dispatch, type SetStateAction, useId, useState } from "react";
import type { LogoSource } from "@/lib/game/setup/join";
import type { PlayPassword } from "@/lib/game/setup/playPassword";
import { nameProblem, type PlaySetup } from "@/lib/game/setup/setup";
import { CountryPicker } from "./CountryPicker";
import { CrosshairPreview, crosshairSummary } from "./CrosshairPicker";
import { SprayWall, spraySummary } from "./SprayPicker";
import css from "./SetupWindow.module.scss";
import shared from "./PlaySetup.module.scss";

export type AdminField = PlayPassword & {
  problem?: string;
  inClear: boolean;
  onChange: (password: PlayPassword) => void;
};

function AdminPassword({ value, remember, problem, inClear, onChange }: AdminField) {
  const id = useId();
  const [show, setShow] = useState(false);
  return (
    <div className={css.admin}>
      <label htmlFor={id}>
        Admin password <small>(optional)</small>
      </label>
      <div>
        <div className={shared.name}>
          <input
            id={id}
            type={show ? "text" : "password"}
            value={value}
            onChange={(e) => onChange({ value: e.target.value, remember })}
            maxLength={32}
            placeholder="Leave blank to play without admin"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={!!problem}
            aria-describedby={id + "-hint"}
          />
          <button type="button" onClick={() => setShow(!show)} aria-controls={id}>
            {show ? "Hide" : "Show"}
          </button>
        </div>
        <label className="chk">
          <input type="checkbox" checked={remember} onChange={(e) => onChange({ value, remember: e.target.checked })} />
          Remember on this device
        </label>
      </div>
      <p id={id + "-hint"} className={problem ? css.problem : undefined}>
        {problem ??
          (remember
            ? "Sent on every join with this profile. Anyone using this browser could read it."
            : "For servers where the host registered your name as an admin. Used for this join only.")}
      </p>
      {inClear && (
        <p className={css.problem}>This page uses HTTP. Your password travels over the network unencrypted.</p>
      )}
    </div>
  );
}

type Props = {
  setup: PlaySetup;
  setSetup: Dispatch<SetStateAction<PlaySetup>>;
  nameTaken: boolean;
  admin?: AdminField;
  contentBase: LogoSource;
  picture: string | null;
  onSection: (section: "Spray" | "Crosshair") => void;
};

export function SetupProfile({ setup, setSetup, nameTaken, admin, contentBase, picture, onSection }: Props) {
  const id = useId();
  const problem = nameProblem(setup.name);
  const hint =
    problem ?? (nameTaken ? "Another profile has this name. The server would rename one of you." : undefined);
  return (
    <>
      <div className={css.fields}>
        <label className={css.nickname}>
          Name in game
          <span className={shared.name}>
            <input
              value={setup.name}
              onChange={(e) => setSetup((s) => ({ ...s, name: e.target.value }))}
              maxLength={24}
              aria-label="Name in game"
              aria-invalid={!!problem}
              aria-describedby={hint ? id + "-hint" : undefined}
              autoComplete="off"
              spellCheck={false}
            />
            <small aria-hidden="true">{setup.name.length}/24</small>
          </span>
        </label>
        <CountryPicker
          value={setup.flag}
          describedBy={id + "-flag"}
          onChange={(flag) => setSetup((s) => ({ ...s, flag }))}
        />
      </div>
      {hint && (
        <p className={css.problem} id={id + "-hint"}>
          {hint}
        </p>
      )}
      <p id={id + "-flag"}>
        {setup.flag === "auto"
          ? "Frag16.com estimates your country from your connection and shows its flag to other players."
          : setup.flag === "hidden"
            ? "No flag or country lookup. Pick a country to show its flag to other players."
            : "Other players see the flag you chose, wherever you play."}
      </p>
      {admin && <AdminPassword {...admin} />}
      <h3 className={css.group}>In-game appearance</h3>
      <div className={css.shortcuts}>
        <button type="button" onClick={() => onSection("Spray")}>
          <SprayWall base={contentBase} spray={setup.spray} picture={picture} />
          <span>
            <b>Spray</b>
            <small>{spraySummary(setup.spray)}</small>
          </span>
        </button>
        <button type="button" onClick={() => onSection("Crosshair")}>
          <CrosshairPreview crosshair={setup.crosshair} />
          <span>
            <b>Crosshair</b>
            <small>{crosshairSummary(setup.crosshair)}</small>
          </span>
        </button>
      </div>
    </>
  );
}
