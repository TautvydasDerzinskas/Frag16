"use client";

// Game pictures in our screens: the buy screen's TGAs and portraits drawn from models (lib/game/model). Both decode
// after the screen shows, so each holds its place with a fallback (or nothing) until the picture is ready.
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { ModelLook, Pictures } from "@/lib/game/model/pictures";

/** Loads a picture when `key` (what `load` loads, from `pictures`) changes; undefined until it's ready. */
function usePicture(pictures: Pictures, key: string, load: () => Promise<string | undefined>): string | undefined {
  const [url, setUrl] = useState<{ key: string; url: string | undefined }>();
  const loader = useRef(load);
  loader.current = load;
  useEffect(() => {
    let live = true;
    void loader.current().then((u) => live && setUrl({ key, url: u }));
    return () => {
      live = false;
    };
  }, [pictures, key]);
  return url?.key === key ? url.url : undefined;
}

/** A game image (TGA from the game files); `fallback` while it decodes or if the files lack it. */
export function GameImage({
  pictures,
  path,
  alt,
  fallback = null,
}: {
  pictures: Pictures;
  path: string;
  alt: string;
  fallback?: ReactNode;
}) {
  const url = usePicture(pictures, path, () => pictures.image(path));
  return url ? <img src={url} alt={alt} draggable={false} /> : fallback;
}

/** A model drawn for the screen at twice its CSS size, for sharp edges; `fallback` until it's drawn or if it can't be. */
export function ModelImage({
  pictures,
  look,
  alt,
  fallback = null,
}: {
  pictures: Pictures;
  look: ModelLook;
  alt: string;
  fallback?: ReactNode;
}) {
  const url = usePicture(pictures, JSON.stringify(look), () =>
    pictures.model({ ...look, width: look.width * 2, height: look.height * 2 }),
  );
  return url ? <img src={url} alt={alt} width={look.width} height={look.height} draggable={false} /> : fallback;
}
