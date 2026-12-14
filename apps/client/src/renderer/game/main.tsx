// The game page (game.html): the web app's game screen (apps/web GameScreen, every Frag16 overlay with it), joining the
// server the launcher got ready, as the profile picked there (join.ts's ticket). Datagrams go over UDP from the main
// process (transport.ts), and the game files come from this computer (store.ts), the engine's own downloads too
// (downloads.ts). The window plays it full screen, and keeps it so (src/main/main.ts): its Esc menu has no way out of
// full screen, but Quit; leaving goes back to the launcher, in its window.
import { createRoot } from "react-dom/client";
import "@/app/globals.scss";
import { GameScreen } from "@/components/game/GameScreen";
import { memoryStorage, openProfileBook } from "@/lib/game/setup/profileBook";
import { touchesProfiles } from "@/lib/game/setup/profileStore";
import { contentReader, downloadSocket } from "../downloads";
import { inviteLink, leaveNote, passLink, readTicket } from "../join";
import { PICTURES } from "../pictures";
import { localStore } from "../store";
import { linkTransport } from "../transport";

const LAUNCHER = "index.html";
const api = window.frag16;

function storage(kind: "localStorage" | "sessionStorage"): Storage | null {
  try {
    return window[kind];
  } catch {
    return null;
  }
}

const session = storage("sessionStorage");
const ticket = readTicket(session);
if (!ticket) location.replace(LAUNCHER);
else {
  const { address, contentBase, profile, password, server } = ticket;
  document.title = `${server.name} · Frag16`;
  // The engine's own downloads come from this computer (downloads.ts). Its class stands in for the browser's: SOCKFS
  // asks only for what DownloadSocket has.
  window.WebSocket = downloadSocket(
    contentReader(window.fetch.bind(window), contentBase),
  ) as unknown as typeof WebSocket;
  const book = openProfileBook({
    local: storage("localStorage") ?? memoryStorage(),
    session: session ?? memoryStorage(),
    // A profile's admin secret is its own on each server, as on frag16.com.
    server: address,
    watch: (onChange) => {
      const onStorage = (e: StorageEvent) => {
        if (e.storageArea === window.localStorage && touchesProfiles(e.key)) onChange();
      };
      window.addEventListener("storage", onStorage);
      return () => window.removeEventListener("storage", onStorage);
    },
  });
  // A frag16:// link mid-match: leaving for its server is the player's call.
  api.links.onLink(() => {
    void api.links.take().then((next) => {
      if (!next || next === address) return;
      if (!confirm(`A frag16:// link asks to join ${next}. Leave ${server.name} for it?`)) return;
      passLink(session, next);
      location.assign(LAUNCHER);
    });
  });
  createRoot(document.getElementById("root")!).render(
    <GameScreen
      server={{ id: address, amxx: false, ...server }}
      name={book.open(profile)?.setup.name ?? "Player"}
      contentBase={contentBase}
      bridge={{ kind: "link", open: () => linkTransport(api.game, address) }}
      exit={{
        href: LAUNCHER,
        label: "Back to servers",
        onEnded: (reason) => leaveNote(session, { server: server.name, reason }),
      }}
      countPlayers={async () => {
        const probe = await api.servers.probe(address);
        return probe && { players: probe.players, slots: probe.slots, map: probe.map };
      }}
      setup={{ book, profile: { id: profile, password } }}
      pictures={PICTURES}
      store={async () => localStore(contentBase)}
      keptFullscreen
      menu={{
        invite: inviteLink(ticket),
        quit: { run: () => api.app.quit(), keys: api.platform === "darwin" ? "⌘Q" : undefined },
      }}
    />,
  );
}
