import type { Dispatch, SetStateAction } from "react";
import { BOB, type Hands, showBob } from "@/lib/game/setup/hands";
import { SENSITIVITY, showSensitivity, snap } from "@/lib/game/setup/picture";
import type { PlaySetup } from "@/lib/game/setup/setup";
import { Setting, Slider, Switch } from "./controls";
import css from "./PlaySetup.module.scss";

export function ControlSettings({
  setup,
  setSetup,
}: {
  setup: PlaySetup;
  setSetup: Dispatch<SetStateAction<PlaySetup>>;
}) {
  const setHands = <K extends keyof Hands>(key: K, value: Hands[K]) =>
    setSetup((s) => ({ ...s, hands: { ...s.hands, [key]: value } }));

  return (
    <div className={css.settings}>
      <Setting label="Mouse sensitivity" hint="How far the view turns for a move of the mouse">
        <Slider
          label="Mouse sensitivity"
          min={SENSITIVITY.min}
          max={SENSITIVITY.max}
          step={SENSITIVITY.step}
          value={setup.sensitivity}
          onChange={(v) => setSetup((s) => ({ ...s, sensitivity: snap(SENSITIVITY, v) }))}
          show={showSensitivity}
        />
      </Setting>
      <div className={css.group}>Weapon</div>
      <Setting label="Show weapons in hands">
        <Switch label="Show weapons in hands" on={setup.hands.show} onChange={(v) => setHands("show", v)} />
      </Setting>
      <Setting label="Right hand mode" hint="Off holds the weapon in the left hand">
        <Switch label="Right hand mode" on={setup.hands.right} onChange={(v) => setHands("right", v)} />
      </Setting>
      <Setting label="Hand bob while running" hint="How much the weapon and the view sway as you run">
        <Slider
          label="Hand bob while running"
          min={BOB.min}
          max={BOB.max}
          step={BOB.step}
          value={setup.hands.bob}
          onChange={(v) => setHands("bob", snap(BOB, v))}
          show={showBob}
        />
      </Setting>

      <div className={css.group}>In game</div>
      <Setting label="FPS counter" hint="Shift + F or F8 in game">
        <Switch label="FPS counter in game" on={setup.fps} onChange={(fps) => setSetup((s) => ({ ...s, fps }))} />
      </Setting>
      <Setting label="Luck roulette between rounds">
        <Switch
          label="Luck roulette between rounds"
          on={setup.roulette}
          onChange={(roulette) => setSetup((s) => ({ ...s, roulette }))}
        />
      </Setting>
    </div>
  );
}
