// The web play page, frag16.com/play/?server=<ip>:<port>: the web app's game screen (apps/web GameScreen, every Frag16
// overlay with it), joining a server frag16.com lists through play.frag16.com (src/server). The page, the engine and the
// packs that ship with it come from frag16.com, from one build (scripts/page.ts); the game's files and the link to the
// server come from play.frag16.com. Leaving goes back to the server list.
import { createRoot } from "react-dom/client";
import "@/app/globals.scss";
import { GameScreen } from "@/components/game/GameScreen";
import { memoryStorage, openProfileBook } from "@/lib/game/setup/profileBook";
import { touchesProfiles } from "@/lib/game/setup/profileStore";
import { socketBridge } from "@/lib/game/transport/socketBridge";
import { contentReader, downloadSocket } from "../../../client/src/renderer/downloads";
import { leaveNote } from "../../../play/src/page/back";
import { Offline } from "../../../play/src/page/Offline";
import { countPlayers, DOWNLOADS, inviteLink, joinPlace, loadServer, SERVICE_META } from "./join";

const SERVERS = "/servers/";
const exit = { href: SERVERS, label: "Back to servers" };

function storage(kind: "localStorage" | "sessionStorage"): Storage | null {
  try {
    return window[kind];
  } catch {
    return null;
  }
}

const service = document.querySelector<HTMLMetaElement>(`meta[name="${SERVICE_META}"]`)?.content ?? "";
const place = service ? joinPlace(location.search, service) : undefined;
if (!place) location.replace(SERVERS);
else {
  const contentBase = `${place.base}content/`;
  // The engine's own downloads (a server's sv_downloadurl) come from the same content: its HTTP socket is a WebSocket
  // in WebAssembly, which no HTTP server answers, so the page answers it (apps/client renderer/downloads.ts). The
  // game's link keeps the browser's own WebSocket.
  const NativeWebSocket = window.WebSocket;
  window.WebSocket = downloadSocket(
    contentReader(window.fetch.bind(window), contentBase),
  ) as unknown as typeof WebSocket;

  const root = createRoot(document.getElementById("root")!);
  const get = (url: string, init: RequestInit) => fetch(url, init);
  const load = await loadServer(get, place);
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
        bridge={{
          kind: "link",
          open: () =>
            socketBridge(
              place.socket,
              "Couldn't reach web play's link to the server. It may be busy: try again in a moment.",
              NativeWebSocket,
            ),
        }}
        exit={{ ...exit, onEnded: (reason) => leaveNote(session, { server: load.server.name, reason }) }}
        countPlayers={(signal) => countPlayers(get, place, signal)}
        setup={{ book }}
        pictures="/maps"
        builds={{ base: new URL("build/", location.href).href, ...FRAG16_BUILDS }}
        menu={{ invite: inviteLink(location.origin + location.pathname, place.address), appHref: DOWNLOADS }}
      />,
    );
  }
}
