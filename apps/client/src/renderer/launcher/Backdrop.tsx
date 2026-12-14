// A screen's backdrop: a map's picture, full bleed (the loading screen's, @frag16/protocol maps), under a scrim that
// keeps the glass panels readable. Dimmed and blurred behind the screens that aren't about a map.
import { mapPicture } from "@frag16/protocol/maps";
import { useState } from "react";
import { PICTURES } from "../pictures";
import css from "./Launcher.module.scss";

export function Backdrop({ map, dim = false }: { map: string; dim?: boolean }) {
  const picture = mapPicture(map, "backdrop", PICTURES);
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <div className={dim ? `${css.backdrop} ${css.dim}` : css.backdrop} aria-hidden="true">
      {picture && failed !== picture.src && (
        <img key={picture.src} src={picture.src} alt="" decoding="async" onError={() => setFailed(picture.src)} />
      )}
      <div className={css.scrim} />
    </div>
  );
}
