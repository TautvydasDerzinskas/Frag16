// Frag16 Server's play page: the web client's game screen (apps/web), joining the server the Docker image runs
// over WebTransport. scripts/build.ts bundles it, with next/link as a plain link (link.tsx).
import { createRoot } from "react-dom/client";
import "@/app/globals.scss";
import { GameScreen, type GameExit } from "@/components/game/GameScreen";
import { memoryStorage, openProfileBook } from "../../../web/lib/game/setup/profileBook";
import { touchesProfiles } from "../../../web/lib/game/setup/profileStore";
import { backTo, inviteLink, leaveNote } from "./back";
import { Offline } from "./Offline";
import { PICTURES } from "./pictures";
import { profileStorage } from "./profiles";
import { countPlayers, loadServer, renameLegacyKeys, SERVER_ID, playSupport } from "./server";

/** The page's storage, or null where the browser refuses it (some private windows throw on access). */
function pageStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** This tab's own storage: which player profile it plays as. */
function tabStorage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** Calls back when another tab changes the player profiles. */
function watchProfiles(onChange: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.storageArea === window.localStorage && touchesProfiles(e.key)) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

renameLegacyKeys(pageStorage());
const exit: GameExit = backTo(location.search);
const root = createRoot(document.getElementById("root")!);
const unsupported = playSupport(window.isSecureContext, typeof WebTransport !== "undefined");
const load = unsupported ?? (await loadServer((url) => fetch(url, { cache: "no-store" })));
if (load.kind === "offline") root.render(<Offline message={load.message} exit={exit} />);
else {
  document.title = `${load.server.name} · Frag16 Server`;
  const book = openProfileBook({
    local: profileStorage(pageStorage()),
    session: tabStorage() ?? memoryStorage(),
    server: SERVER_ID,
    watch: watchProfiles,
  });
  root.render(
    <GameScreen
      server={load.server}
      name={book.tab().profile?.setup.name ?? "Player"}
      contentBase="content/"
      bridge={{ kind: "host", url: new URL("connect", location.href).href }}
      exit={{ ...exit, onEnded: (reason) => leaveNote(tabStorage(), { server: load.server.name, reason }) }}
      countPlayers={(signal) => countPlayers((url, init) => fetch(url, init), signal)}
      setup={{ book }}
      pictures={PICTURES}
      menu={{ invite: inviteLink(location.href) }}
    />,
  );
}
