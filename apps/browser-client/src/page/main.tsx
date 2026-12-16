// The site supplies the page and engine. The chosen host supplies the game data and socket.
import { createRoot } from "react-dom/client";
import "@/app/globals.scss";
import { GameScreen } from "@/components/game/GameScreen";
import { memoryStorage, openProfileBook } from "@/lib/game/setup/profileBook";
import { touchesProfiles } from "@/lib/game/setup/profileStore";
import { hostConnection } from "./transport";
import { contentReader, downloadSocket } from "../../../client/src/renderer/downloads";
import { leaveNote } from "../../../play/src/page/back";
import { Offline } from "../../../play/src/page/Offline";
import { countPlayers, DOWNLOADS, inviteLink, joinPlace, loadServer } from "./join";

const SERVERS = "/servers/";
const exit = { href: SERVERS, label: "Back to servers" };

function storage(kind: "localStorage" | "sessionStorage"): Storage | null {
  try {
    return window[kind];
  } catch {
    return null;
  }
}

const root = createRoot(document.getElementById("root")!);
const get = (url: string, init: RequestInit) =>
  fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(15000) });
const place = await joinPlace(location.search, get, ["127.0.0.1", "localhost"].includes(location.hostname)).catch(
  () => undefined,
);
if (!place)
  root.render(
    <Offline
      message="This server isn't listed for web play right now. Try the downloaded client or choose another server."
      exit={exit}
    />,
  );
else if (typeof WebTransport === "undefined")
  root.render(
    <Offline
      message="Web play needs a browser with WebTransport support. Update your browser or use the downloaded client."
      exit={exit}
    />,
  );
else {
  const host = hostConnection(place);
  window.addEventListener("pagehide", () => host.close());
  const contentBase = `${place.base}content/`;
  // Answer the WebAssembly engine's emulated HTTP downloads over this same session.
  window.WebSocket = downloadSocket(contentReader(host.get, contentBase)) as unknown as typeof WebSocket;
  const load = await loadServer(host.get, place);
  if (load.kind === "offline") root.render(<Offline message={load.message} exit={exit} />);
  else {
    document.title = `${load.server.name} · Frag16`;
    const session = storage("sessionStorage");
    const book = openProfileBook({
      local: storage("localStorage") ?? memoryStorage(),
      session: session ?? memoryStorage(),
      // A profile's admin secret is its own on each server.
      server: place.address,
      watch: (onChange) => {
        const onStorage = (e: StorageEvent) => {
          if (e.storageArea === window.localStorage && touchesProfiles(e.key)) onChange();
        };
        window.addEventListener("storage", onStorage);
        return () => window.removeEventListener("storage", onStorage);
      },
    });
    root.render(
      <GameScreen
        server={load.server}
        name={book.tab().profile?.setup.name ?? "Player"}
        contentBase={contentBase}
        logoSource={{ base: contentBase, get: host.get }}
        bridge={{ kind: "link", open: host.open }}
        exit={{ ...exit, onEnded: (reason) => leaveNote(session, { server: load.server.name, reason }) }}
        countPlayers={(signal) => countPlayers(host.get, place, signal)}
        setup={{ book }}
        pictures="/maps"
        builds={{ base: new URL("build/", location.href).href, ...FRAG16_BUILDS }}
        menu={{ invite: inviteLink(location.origin + location.pathname, place.address), appHref: DOWNLOADS }}
      />,
    );
  }
}
