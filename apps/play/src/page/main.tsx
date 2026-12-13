// Frag16 Server's play page: the web client's game screen (apps/web), joining the server the Docker image runs
// through the bridge beside the page. scripts/build.ts bundles it, with next/link as a plain link (link.tsx).
import { createRoot } from "react-dom/client";
import "@/app/globals.scss";
import { GameScreen, type GameExit } from "@/components/game/GameScreen";
import { Offline } from "./Offline";
import { loadServer, loadSetup, renameLegacyKeys, saveSetup, socketUrl } from "./server";

/** The page's storage, or null where the browser refuses it (some private windows throw on access). */
function pageStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

renameLegacyKeys(pageStorage());
const exit: GameExit = { href: "../", label: "Back to Frag16 Server" };
const root = createRoot(document.getElementById("root")!);
const load = await loadServer((url) => fetch(url, { cache: "no-store" }));
if (load.kind === "offline") root.render(<Offline message={load.message} exit={exit} />);
else {
  document.title = `${load.server.name} · Frag16 Server`;
  const storage = pageStorage();
  const kept = loadSetup(storage);
  root.render(
    <GameScreen
      server={load.server}
      name={kept.setup.name}
      guest={false}
      loginHref=""
      contentBase="content/"
      bridge={{ kind: "server", url: socketUrl(location.href) }}
      exit={exit}
      setup={{
        initial: kept.setup,
        picture: kept.picture,
        save: (setup, picture) => saveSetup(storage, setup, picture),
      }}
    />,
  );
}
