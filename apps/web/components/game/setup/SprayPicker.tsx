// The spray: a preview on a wall, Frag16's own sprays, the game's Half-Life logos with their colours, and the player's
// own picture.
import type { LogoSource } from "@/lib/game/setup/join";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { drawArt, drawLogo, loadLogo, pictureSpray } from "@/lib/game/setup/join";
import {
  logoName,
  SPRAY_COLOURS,
  SPRAY_LOGOS,
  SPRAY_SIZE,
  type Spray,
  type SprayColour,
  type SprayLogo,
  sprayRgb,
} from "@/lib/game/setup/spray";
import { FRAG16_SPRAYS, frag16Spray } from "@/lib/game/setup/sprays";
import { radioKeys } from "./controls";
import css from "./PlaySetup.module.scss";

/** The logos in the grid are drawn light, so each shows on the dark buttons whatever the spray's colour. */
const GRID_RGB = [222, 218, 200] as const;

export function spraySummary(spray: Spray): string {
  if (spray.kind === "picture") return "Your picture";
  if (spray.kind === "frag16") return frag16Spray(spray.art)?.name ?? "Frag16";
  return `${logoName(spray.logo)}, ${SPRAY_COLOURS.find((c) => c.id === spray.colour)!.name.toLowerCase()}`;
}

/** One of Frag16's sprays. */
function ArtCanvas({ art }: { art: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) drawArt(canvas.current, art);
  }, [art]);
  return <canvas ref={canvas} className={css.smooth} width={SPRAY_SIZE} height={SPRAY_SIZE} />;
}

/** A stock logo in a colour, drawn once it has loaded from the content host. */
function LogoCanvas({
  base,
  logo,
  rgb,
  onMissing,
}: {
  base: LogoSource;
  logo: SprayLogo;
  rgb: readonly [number, number, number];
  onMissing?: (logo: SprayLogo) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [r, g, b] = rgb;
  useEffect(() => {
    let live = true;
    void loadLogo(base, logo).then((loaded) => {
      if (!live) return;
      if (!loaded) onMissing?.(logo);
      else if (canvas.current) drawLogo(canvas.current, loaded, [r, g, b]);
    });
    return () => {
      live = false;
    };
  }, [base, logo, r, g, b, onMissing]);
  return <canvas ref={canvas} width={64} height={64} />;
}

/** The spray on a bit of wall, as the game blends it over one. */
export function SprayWall({ base, spray, picture }: { base: LogoSource; spray: Spray; picture: string | null }) {
  return (
    <div className={css.wall} aria-hidden="true">
      {spray.kind === "picture" ? (
        picture && <img className={css.smooth} src={picture} alt="" width={SPRAY_SIZE} height={SPRAY_SIZE} />
      ) : spray.kind === "frag16" ? (
        <ArtCanvas art={spray.art} />
      ) : (
        <LogoCanvas base={base} logo={spray.logo} rgb={sprayRgb(spray.colour)} />
      )}
    </div>
  );
}

/** The spray picker's choices, in the order they show: Frag16's, then the Half-Life logos. */
const choiceKey = (spray: Spray) =>
  spray.kind === "frag16" ? `frag16:${spray.art}` : spray.kind === "logo" ? `logo:${spray.logo}` : "picture";
const KEYS = [...FRAG16_SPRAYS.map((a) => `frag16:${a.id}`), ...SPRAY_LOGOS.map((l) => `logo:${l}`)];

type Props = {
  base: LogoSource;
  spray: Spray;
  picture: string | null;
  onChange: (spray: Spray, picture: string | null) => void;
};

export function SprayPicker({ base, spray, picture, onChange }: Props) {
  const [missing, setMissing] = useState<ReadonlySet<SprayLogo>>(() => new Set());
  const [problem, setProblem] = useState<string | undefined>(undefined);
  const file = useRef<HTMLInputElement>(null);
  // The logos' colour stays as it was while another kind of spray is chosen.
  const [colour, setColour] = useState<SprayColour>(spray.kind === "logo" ? spray.colour : "orange");
  const onMissing = useRef((logo: SprayLogo) => setMissing((m) => new Set(m).add(logo))).current;

  const choose = (key: string) => {
    const [kind, name] = key.split(":") as [string, string];
    if (kind === "frag16") onChange({ kind: "frag16", art: name }, picture);
    else onChange({ kind: "logo", logo: name as SprayLogo, colour }, picture);
  };
  const chooseColour = (next: SprayColour) => {
    setColour(next);
    if (spray.kind === "logo") onChange({ ...spray, colour: next }, picture);
  };
  const onFile = async (chosen: File | undefined) => {
    if (!chosen) return;
    try {
      const png = await pictureSpray(chosen);
      setProblem(undefined);
      onChange({ kind: "picture" }, png);
    } catch {
      setProblem("That file isn't a picture this browser can open.");
    }
  };
  const own = spray.kind === "picture";
  const current = choiceKey(spray);
  const radio = (key: string, label: string, first: boolean) => ({
    type: "button" as const,
    role: "radio",
    "aria-checked": key === current,
    "aria-label": label,
    title: label,
    // The group's one tab stop: the chosen spray, or the first while the player's picture is chosen.
    tabIndex: key === current || (own && first) ? 0 : -1,
    onClick: () => choose(key),
  });

  return (
    <div className={css.drawer} id="setup-spray">
      <SprayWall base={base} spray={spray} picture={picture} />
      <div className={css.picker}>
        <div
          className={css.sprays}
          role="radiogroup"
          tabIndex={-1}
          aria-label="Spray"
          onKeyDown={radioKeys(
            KEYS.filter((k) => !missing.has(k.slice("logo:".length) as SprayLogo)),
            own ? KEYS[0]! : current,
            choose,
          )}
        >
          <span className={css.sprayGroup} aria-hidden="true">
            Frag16
          </span>
          <div className={css.arts}>
            {FRAG16_SPRAYS.map((art, i) => (
              <button key={art.id} className={css.logo} {...radio(`frag16:${art.id}`, art.name, i === 0)}>
                <ArtCanvas art={art.id} />
              </button>
            ))}
          </div>
          <span className={css.sprayGroup} aria-hidden="true">
            Half-Life logos
          </span>
          <div className={css.logos}>
            {SPRAY_LOGOS.map((logo) => (
              <button
                key={logo}
                className={css.logo}
                {...radio(`logo:${logo}`, logoName(logo), false)}
                disabled={missing.has(logo)}
              >
                <LogoCanvas base={base} logo={logo} rgb={GRID_RGB} onMissing={onMissing} />
              </button>
            ))}
          </div>
        </div>
        <div className={css.sprayRow}>
          <div
            className={css.swatches}
            role="radiogroup"
            tabIndex={-1}
            aria-label="Logo colour"
            onKeyDown={radioKeys(
              SPRAY_COLOURS.map((c) => c.id),
              colour,
              chooseColour,
            )}
          >
            {SPRAY_COLOURS.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                className={css.swatch}
                style={{ "--swatch": `rgb(${c.rgb.join(" ")})` } as CSSProperties}
                aria-checked={spray.kind === "logo" && colour === c.id}
                tabIndex={colour === c.id ? 0 : -1}
                aria-label={c.name}
                title={c.name}
                disabled={spray.kind !== "logo"}
                onClick={() => chooseColour(c.id)}
              />
            ))}
          </div>
          <button
            type="button"
            className={css.own}
            aria-pressed={own}
            onClick={() => {
              // A picture kept from before is chosen again; once chosen, the button picks another.
              if (picture && !own) onChange({ kind: "picture" }, picture);
              else file.current?.click();
            }}
          >
            {picture && <img src={picture} alt="" width={18} height={18} />}
            {own ? "Choose another" : "Your picture"}
          </button>
          <input
            ref={file}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            hidden
            onChange={(e) => {
              void onFile(e.currentTarget.files?.[0]);
              e.currentTarget.value = "";
            }}
          />
        </div>
        <p className={problem ? `${css.hint} ${css.problem}` : css.hint} role={problem ? "alert" : undefined}>
          {problem ??
            (own
              ? `Your picture, fitted into ${SPRAY_SIZE} × ${SPRAY_SIZE}.`
              : spray.kind === "frag16"
                ? "Colours are for the Half-Life logos. Press T in the game to spray."
                : "Press T in the game to spray.")}
        </p>
      </div>
    </div>
  );
}
