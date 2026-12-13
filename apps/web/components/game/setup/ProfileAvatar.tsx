// A player profile's avatar (design/play-profiles.html): its initials, or one of Frag16's sprays, on its colour. Only
// this browser shows it.
import { type CSSProperties, useEffect, useRef } from "react";
import { drawArt } from "@/lib/game/setup/join";
import { type Avatar, AVATAR_COLOURS, initials } from "@/lib/game/setup/profiles";
import { SPRAY_SIZE } from "@/lib/game/setup/spray";
import css from "./Profiles.module.scss";

/** One of Frag16's sprays, painted as the game's are. */
export function ArtCanvas({ art }: { art: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (canvas.current) drawArt(canvas.current, art);
  }, [art]);
  return <canvas ref={canvas} width={SPRAY_SIZE} height={SPRAY_SIZE} />;
}

export function ProfileAvatar({ avatar, name, size }: { avatar: Avatar; name: string; size: number }) {
  const colour = AVATAR_COLOURS.find((c) => c.id === avatar.colour) ?? AVATAR_COLOURS[0];
  return (
    <span
      className={css.avatar}
      style={{ "--avatar": colour.hex, "--size": `${size}px` } as CSSProperties}
      aria-hidden="true"
    >
      {avatar.kind === "art" ? <ArtCanvas art={avatar.art} /> : initials(name)}
    </span>
  );
}
