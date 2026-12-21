// Graphics: the four presets (graphics.ts calls them profiles; the window says presets, as player profiles are
// people), then every setting under them. Picking a preset sets the rows, and the rows it changed flash; changing a
// row makes the settings Custom. The frame rate and brightness (design/picture-settings.html, option A, without its
// colours and sharpness: see docs/game-client.md, Frame rate) are taste, not speed against looks, so presets leave
// them as they are.
import { useEffect, useRef, useState } from "react";
import {
  ANISOTROPY,
  BLOOD,
  type Blood,
  BODIES,
  DECALS,
  drawSize,
  fewerPixels,
  type Graphics,
  PROFILE_NAMES,
  type Profile,
  RESOLUTIONS,
  type Resolution,
} from "@/lib/game/setup/graphics";
import {
  BRIGHTNESS,
  FRAME_RATES,
  type FrameRate,
  GAMMA,
  type Picture,
  showBrightness,
  showGamma,
  snap,
} from "@/lib/game/setup/picture";
import { type PlaySetup, withProfile, withSetting } from "@/lib/game/setup/setup";
import { Pick, radioKeys, Setting, Slider, Switch } from "./controls";
import css from "./PlaySetup.module.scss";

const PROFILE_TEXT: Record<Profile, { name: string; text: string }> = {
  recommended: { name: "Recommended", text: "Smooth fights in sharp, anti-aliased 1080p, effects off" },
  performance: { name: "Performance", text: "Smoothest in big fights: 720p, effects off" },
  best: { name: "Best graphics", text: "Native resolution, anti-aliased, every effect on" },
  custom: { name: "Custom", text: "Your own mix of the settings below" },
};

const RESOLUTION_NAMES: Record<Resolution, string> = { 720: "720p", 1080: "1080p", 1440: "1440p", native: "Native" };
const ANISOTROPY_NAMES = { 1: "Off", 4: "4×", 16: "16×" } as const;
const DECAL_NAMES = { 0: "None", 50: "Few", 300: "Some", 4096: "All" } as const;
const BODY_NAMES = { 10: "10 s", 60: "1 min", 600: "Round" } as const;
const BLOOD_NAMES: Record<Blood, string> = { server: "Server's", on: "On", off: "Off" };
const FRAME_RATE_NAMES: Record<FrameRate, string> = { screen: "With the screen", unlimited: "Unlimited" };

const options = <T extends string | number>(values: readonly T[], names: Record<T, string>) =>
  values.map((value) => ({ value, label: names[value] }));

/** The window's size in CSS pixels and the screen's pixel ratio, kept up to date: the game fills the window. */
function useScreen() {
  const read = () => ({ width: window.innerWidth, height: window.innerHeight, ratio: window.devicePixelRatio || 1 });
  const [screen, setScreen] = useState(read);
  useEffect(() => {
    const onResize = () => setScreen(read());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return screen;
}

function Resolution({ resolution }: { resolution: Resolution }) {
  const { width, height, ratio } = useScreen();
  const draws = drawSize(resolution, width, height, ratio);
  const fewer = fewerPixels(resolution, width, height, ratio);
  return (
    <div className={css.readout}>
      Draws{" "}
      <b>
        {draws.width} × {draws.height}
      </b>
      {fewer > 1
        ? ` and stretches it to the window · ${fewer.toFixed(1).replace(/\.0$/, "")}× fewer pixels than Native`
        : ", every pixel the screen has"}
    </div>
  );
}

const NONE: ReadonlySet<keyof Graphics> = new Set();

type Props = { setup: PlaySetup; onChange: (setup: PlaySetup) => void };

export function GraphicsSettings({ setup, onChange }: Props) {
  // The rows a preset just changed, lit for a moment.
  const [flash, setFlash] = useState(NONE);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const g = setup.graphics;
  const pickProfile = (profile: Profile) => {
    const next = withProfile(setup, profile);
    const changed = (Object.keys(g) as (keyof Graphics)[]).filter((k) => next.graphics[k] !== g[k]);
    onChange(next);
    setFlash(new Set(changed));
    window.clearTimeout(timer.current);
    // Taking the light off after a frame lets it fade (the rows' background transition).
    timer.current = window.setTimeout(() => setFlash(NONE), 80);
  };
  const set = <K extends keyof Graphics>(key: K, value: Graphics[K]) => onChange(withSetting(setup, key, value));
  const lit = (key: keyof Graphics) => flash.has(key);
  // Brightness and the frame rate are taste: a preset leaves them, and changing them leaves the preset.
  const setPicture = <K extends keyof Picture>(key: K, value: Picture[K]) =>
    onChange({ ...setup, picture: { ...setup.picture, [key]: value } });

  return (
    <>
      <div
        className={css.profiles}
        role="radiogroup"
        tabIndex={-1}
        aria-label="Graphics preset"
        onKeyDown={radioKeys(PROFILE_NAMES, setup.profile, pickProfile)}
      >
        {PROFILE_NAMES.map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            className={css.profile}
            aria-checked={setup.profile === p}
            tabIndex={setup.profile === p ? 0 : -1}
            onClick={() => pickProfile(p)}
          >
            <b>{PROFILE_TEXT[p].name}</b>
            <small>{PROFILE_TEXT[p].text}</small>
          </button>
        ))}
      </div>
      <div className={css.settings}>
        <Setting
          label="Resolution"
          cost="GPU"
          changed={lit("resolution")}
          after={<Resolution resolution={g.resolution} />}
        >
          <Pick
            label="Resolution"
            options={options(RESOLUTIONS, RESOLUTION_NAMES)}
            value={g.resolution}
            onChange={(v) => set("resolution", v)}
          />
        </Setting>
        <Setting
          label="Anti-aliasing"
          hint="Smooths jagged edges. Costly at Native on a sharp screen"
          cost="GPU"
          changed={lit("antialias")}
        >
          <Switch label="Anti-aliasing" on={g.antialias} onChange={(v) => set("antialias", v)} />
        </Setting>
        <Setting
          label="Texture filtering"
          hint="Sharper floors and walls at an angle"
          cost="GPU"
          changed={lit("anisotropy")}
        >
          <Pick
            label="Texture filtering"
            options={options(ANISOTROPY, ANISOTROPY_NAMES)}
            value={g.anisotropy}
            onChange={(v) => set("anisotropy", v)}
          />
        </Setting>
        <Setting label="Frame rate" hint="Unlimited: less delay, but uneven frames and more heat">
          <Pick
            label="Frame rate"
            options={options(FRAME_RATES, FRAME_RATE_NAMES)}
            value={setup.picture.frameRate}
            onChange={(v) => setPicture("frameRate", v)}
          />
        </Setting>
        <Setting label="Brightness" hint="Lights up the shadows, not the HUD">
          <Slider
            label="Brightness"
            min={BRIGHTNESS.min}
            max={BRIGHTNESS.max}
            step={BRIGHTNESS.step}
            value={setup.picture.brightness}
            onChange={(v) => setPicture("brightness", snap(BRIGHTNESS, v))}
            show={showBrightness}
          />
        </Setting>
        <Setting label="Gamma" hint="Lifts the dark and middle tones">
          <Slider
            label="Gamma"
            min={GAMMA.min}
            max={GAMMA.max}
            step={GAMMA.step}
            value={setup.picture.gamma}
            onChange={(v) => setPicture("gamma", snap(GAMMA, v))}
            show={showGamma}
          />
        </Setting>
      </div>
    </>
  );
}

export function PresetLink({ profile, onDisplay }: { profile: Profile; onDisplay: () => void }) {
  return (
    <button className="btn" type="button" onClick={onDisplay}>
      {PROFILE_TEXT[profile].name} preset ›
    </button>
  );
}

export function EffectsSettings({ setup, onChange }: Props) {
  const g = setup.graphics;
  const set = <K extends keyof Graphics>(key: K, value: Graphics[K]) => onChange(withSetting(setup, key, value));
  return (
    <div className={css.settings}>
      <Setting
        label="Muzzle-flash lighting"
        hint="Shots and blasts light up the walls. Always on in Zombie Plague, for its flares"
        cost="CPU"
      >
        <Switch label="Muzzle-flash lighting" on={g.dynamicLights} onChange={(v) => set("dynamicLights", v)} />
      </Setting>
      <Setting label="Player shadows" cost="CPU">
        <Switch label="Player shadows" on={g.shadows} onChange={(v) => set("shadows", v)} />
      </Setting>
      <Setting
        label="One model per team"
        hint="Every terrorist and every counter-terrorist looks the same. Zombie Plague and Warcraft 3 servers turn it off"
        cost="GPU"
      >
        <Switch label="One model per team" on={g.minModels} onChange={(v) => set("minModels", v)} />
      </Setting>
      <Setting label="Bullet impact sparks and dust" cost="CPU">
        <Switch label="Bullet impact sparks and dust" on={g.impacts} onChange={(v) => set("impacts", v)} />
      </Setting>
      <Setting label="Gun smoke" cost="CPU">
        <Switch label="Gun smoke" on={g.smoke} onChange={(v) => set("smoke", v)} />
      </Setting>
      <Setting label="Rain and snow" hint="On maps that have weather" cost="CPU">
        <Switch label="Rain and snow" on={g.weather} onChange={(v) => set("weather", v)} />
      </Setting>
      <Setting label="Blood" hint="Server's follows the server. With Off you're sent none, so none is drawn" cost="CPU">
        <Pick label="Blood" options={options(BLOOD, BLOOD_NAMES)} value={g.blood} onChange={(v) => set("blood", v)} />
      </Setting>
      <Setting label="Bullet holes and blood" hint="None also hides the marks the map has painted on" cost="GPU">
        <Pick
          label="Bullet holes and blood"
          options={options(DECALS, DECAL_NAMES)}
          value={g.decals}
          onChange={(v) => set("decals", v)}
        />
      </Setting>
      <Setting label="Bodies stay" cost="GPU">
        <Pick
          label="Bodies stay"
          options={options(BODIES, BODY_NAMES)}
          value={g.bodies}
          onChange={(v) => set("bodies", v)}
        />
      </Setting>
    </div>
  );
}
