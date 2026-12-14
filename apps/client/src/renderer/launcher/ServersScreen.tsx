// Servers (design/game-client.html, option B): the selected server's map fills the window; a glass list on the left
// has who's playing, search and the modes, and the servers, pinned ones on top; the map's name and Join sit at the
// bottom. The list is frag16.com's, with each server's ping and players asked of it over UDP. Arrows move, Enter or a
// double-click joins, Esc goes back to Who's playing?.
import { GAME_MODES } from "@frag16/protocol";
import { useCallback, useEffect, useRef, useState } from "react";
import { PinIcon, SearchIcon } from "@/components/Icons";
import { ProfileAvatar } from "@/components/game/setup/ProfileAvatar";
import type { PlayerProfile } from "@/lib/game/setup/profiles";
import { ago, count, MODES } from "../../../../site/src/lib/servers";
import type { ClientApi, Probe, ServerListView } from "../../shared/api";
import { Backdrop } from "./Backdrop";
import { pingLevel, pingText } from "./format";
import css from "./Launcher.module.scss";
import { filterRows, type ModeFilter, type ServerRow, serverRows, stepRow } from "./list";
import { ModeIcon } from "./ModeIcon";

/** How often the list is fetched again while the screen is open: frag16.com counts every fetch. */
const LIST_EVERY_MS = 120_000;
/** How often each server is asked again for its ping and players: UDP to the servers themselves, free. */
const PROBE_EVERY_MS = 20_000;

type Props = {
  api: ClientApi;
  profile: PlayerProfile;
  pins: readonly string[];
  onTogglePin: (address: string) => void;
  onSwitch: () => void;
  onJoin: (row: ServerRow) => void;
  /** A window is open over the screen: its keys wait. */
  busy: boolean;
};

/** frag16.com's list, and what each server and each pinned one said when last asked. */
function useServers(api: ClientApi, pins: readonly string[]) {
  const [view, setView] = useState<ServerListView | null>(null);
  const [probes, setProbes] = useState<ReadonlyMap<string, Probe | null>>(new Map());
  const [loading, setLoading] = useState(true);
  const known = useRef<string[]>([]);
  const pinned = useRef(pins);
  pinned.current = pins;

  const ask = useCallback(
    (addresses: readonly string[]) => {
      for (const address of new Set(addresses)) {
        void api.servers.probe(address).then(
          (probe) => setProbes((m) => new Map(m).set(address, probe)),
          () => setProbes((m) => new Map(m).set(address, null)),
        );
      }
    },
    [api],
  );

  const load = useCallback(
    async (refresh: boolean) => {
      setLoading(true);
      try {
        const next = await api.servers.list(refresh);
        setView(next);
        known.current = next.servers.map((s) => s.address);
        ask([...known.current, ...pinned.current]);
      } finally {
        setLoading(false);
      }
    },
    [api, ask],
  );

  useEffect(() => {
    void load(false);
    const list = setInterval(() => void load(false), LIST_EVERY_MS);
    return () => clearInterval(list);
  }, [load]);
  useEffect(() => {
    ask(pins);
    const again = setInterval(() => ask([...known.current, ...pins]), PROBE_EVERY_MS);
    return () => clearInterval(again);
  }, [ask, pins]);

  return { view, probes, loading, refresh: () => void load(true) };
}

/** "12 + 2 bots of 20", for the hero. */
function playersLine(row: ServerRow): string {
  const bots = Math.min(row.bots, row.players);
  const people = row.players - bots;
  return `${people}${bots ? ` + ${bots} bot${bots === 1 ? "" : "s"}` : ""} of ${row.slots} players`;
}

function Bar({ row }: { row: ServerRow }) {
  const fill = row.slots > 0 ? Math.min(100, Math.round((row.players / row.slots) * 100)) : 0;
  return (
    <span className={row.slots > 0 && row.players >= row.slots ? `${css.bar} ${css.full}` : css.bar}>
      <i style={{ width: `${fill}%` }} />
    </span>
  );
}

export function ServersScreen({ api, profile, pins, onTogglePin, onSwitch, onJoin, busy }: Props) {
  const { view, probes, loading, refresh } = useServers(api, pins);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<ModeFilter>("all");
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(tick);
  }, []);

  const rows = filterRows(serverRows(view?.servers ?? [], probes, pins), { query, mode });
  const current = rows.find((r) => r.address === selected) ?? rows[0];
  const pinnedRows = rows.filter((r) => r.pinned);
  const restRows = rows.filter((r) => !r.pinned);

  const keys = useRef({ rows, current, query });
  keys.current = { rows, current, query };
  useEffect(() => {
    if (busy) return;
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector("dialog[open]")) return;
      const { rows: list, current: row, query: typed } = keys.current;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const next = stepRow(list, row?.address, e.key === "ArrowDown" ? 1 : -1);
        setSelected(next);
        if (next) document.getElementById(rowId(next))?.scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter" && row && joinsOnEnter(e.target)) {
        e.preventDefault();
        onJoin(row);
      } else if (e.key === "Escape") {
        if (typed) setQuery("");
        else onSwitch();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onJoin, onSwitch]);

  const totalPeople = (view?.servers ?? []).reduce((n, s) => n + Math.max(0, s.players - s.bots), 0);
  const canRefresh = !loading && view !== null && now >= view.refreshAt;

  const row = (r: ServerRow) => (
    <li key={r.address} className={r.address === current?.address ? `${css.row} ${css.on}` : css.row}>
      <button
        id={rowId(r.address)}
        type="button"
        className={css.pick}
        aria-current={r.address === current?.address}
        onClick={() => setSelected(r.address)}
        onDoubleClick={() => onJoin(r)}
      >
        <span className={css.rowName}>
          <b>{r.name}</b>
          <small>
            <ModeIcon mode={r.mode} /> <span className={css.mono}>{r.map || "—"}</span>
            {r.country ? ` · ${r.country}` : r.listed ? "" : " · not listed now"}
          </small>
        </span>
        <span className={css.rowPlayers}>
          <Bar row={r} />
          <small>
            {r.players}/{r.slots}
          </small>
        </span>
        <span className={`${css.rowPing} ${typeof r.ping === "number" ? css[pingLevel(r.ping)] : css.muted}`}>
          {pingText(r.ping)}
        </span>
      </button>
      <button
        type="button"
        className={r.pinned ? `${css.pin} ${css.pinned}` : css.pin}
        aria-pressed={r.pinned}
        aria-label={r.pinned ? `Unpin ${r.name}` : `Pin ${r.name} to the top`}
        title={r.pinned ? "Unpin" : "Pin to the top"}
        onClick={() => onTogglePin(r.address)}
      >
        <PinIcon width={14} height={14} />
      </button>
    </li>
  );

  return (
    <>
      <Backdrop map={current?.map ?? "de_dust2"} dim={!current} />
      <section className={`${css.glass} ${css.list}`} aria-label="Servers">
        <div className={css.me}>
          <ProfileAvatar avatar={profile.avatar} name={profile.setup.name} size={30} />
          <span>
            <b>{profile.setup.name}</b>
            <small>Playing as</small>
          </span>
          <button type="button" className="btn" onClick={onSwitch}>
            Switch
          </button>
        </div>
        <div className={css.filters}>
          <label className={css.search}>
            <SearchIcon width={14} height={14} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search servers, maps or modes"
              aria-label="Search servers, maps or modes"
              spellCheck={false}
            />
          </label>
          <div className={css.chips} role="group" aria-label="Mode">
            {(["all", ...GAME_MODES] as const).map((m) => (
              <button
                key={m}
                type="button"
                className={m === mode ? `${css.chip} ${css.on}` : css.chip}
                aria-pressed={m === mode}
                onClick={() => setMode(m)}
              >
                {m !== "all" && <ModeIcon mode={m} />}
                {m === "all" ? "All" : MODES[m]}
              </button>
            ))}
          </div>
        </div>
        <div className={css.rows}>
          {pinnedRows.length > 0 && (
            <>
              <h2 className={css.group}>Pinned</h2>
              <ul>{pinnedRows.map(row)}</ul>
              {restRows.length > 0 && <h2 className={css.group}>All servers</h2>}
            </>
          )}
          <ul>{restRows.map(row)}</ul>
          {rows.length === 0 && (
            <p className={css.empty}>
              {view?.error && !view.servers.length
                ? view.error
                : loading && !view
                  ? "Asking frag16.com for servers…"
                  : query || mode !== "all"
                    ? "No server matches."
                    : "No servers online right now."}
            </p>
          )}
        </div>
        <div className={css.foot}>
          <span>
            {view && view.generatedAt > 0
              ? `${count(view.servers.length, "server")} · ${count(totalPeople, "player")} · frag16.com, ${ago(view.generatedAt, now)}`
              : ""}
            {view?.error && view.servers.length > 0 && <span className={css.problem}> {view.error}</span>}
          </span>
          <button type="button" className="btn" disabled={!canRefresh} onClick={refresh}>
            Refresh
          </button>
        </div>
      </section>
      {current && (
        <section className={css.hero} aria-label={current.name}>
          <div className={css.mapName}>{current.map || "—"}</div>
          <div className={css.serverName}>{current.name}</div>
          <div className={css.chips}>
            {current.mode !== "unknown" && (
              <span className={css.chip}>
                <ModeIcon mode={current.mode} />
                {MODES[current.mode]}
              </span>
            )}
            <span className={css.chip}>{playersLine(current)}</span>
            <span
              className={`${css.chip} ${typeof current.ping === "number" ? css[pingLevel(current.ping)] : css.muted}`}
            >
              {pingText(current.ping)}
            </span>
            <span className={css.chip}>
              {current.country ? `${current.country} · ` : ""}
              {current.address}
            </span>
          </div>
          <div className={css.act}>
            <button type="button" className="btn primary lg" onClick={() => onJoin(current)}>
              Join ▸
            </button>
            <button
              type="button"
              className="btn"
              aria-pressed={current.pinned}
              onClick={() => onTogglePin(current.address)}
            >
              <PinIcon width={14} height={14} />
              {current.pinned ? "Unpin" : "Pin to the top"}
            </button>
            <span className={css.muted}>Enter, or double-click a server</span>
          </div>
        </section>
      )}
    </>
  );
}

/** Enter joins from the list, the search or nowhere in particular; on any other button it presses that button. */
const joinsOnEnter = (target: EventTarget | null) =>
  !(target instanceof HTMLButtonElement) || target.classList.contains(css.pick ?? "");

const rowId = (address: string) => `server-${address.replaceAll(/[^\w-]/g, "_")}`;
