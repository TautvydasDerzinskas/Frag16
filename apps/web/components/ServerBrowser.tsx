"use client";

import type { ServerListing, ServersSnapshot } from "@outpost/protocol";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { setPinned } from "@/actions/favorites";
import { cx } from "@/lib/cx";
import { applyFilters, type Filters, filtersToQuery, type SortKey } from "@/lib/filters";
import { ChevIcon, LockIcon, PinIcon, SearchIcon } from "./Icons";
import css from "./ServerBrowser.module.scss";

type Favorite = { id: string; name: string };
const POLL_MS = 5_000;
const STALE_MS = 20_000;

export function ServerBrowser(props: {
  initial: ServersSnapshot;
  favorites: Favorite[];
  loggedIn: boolean;
  initialFilters: Filters;
}) {
  const router = useRouter();
  const [snap, setSnap] = useState(props.initial);
  const [f, setF] = useState(props.initialFilters);
  const [pins, setPins] = useState(() => new Map(props.favorites.map((x) => [x.id, x.name])));
  const [selected, setSelected] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [now, setNow] = useState(() => props.initial.generatedAt);
  const [moreOpen, setMoreOpen] = useState(false);

  // Live list: one small GET every few seconds while the tab is visible.
  async function refresh() {
    try {
      const res = await fetch("/api/servers", { cache: "no-store" });
      if (res.ok) setSnap((await res.json()) as ServersSnapshot);
    } catch {
      /* keep the last list */
    }
    setNow(Date.now());
  }
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => document.visibilityState === "visible" && void refresh(), POLL_MS);
    return () => clearInterval(t);
  }, []);

  // Keep the URL in step with the filters (no navigation, no history spam).
  useEffect(() => {
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${filtersToQuery(f)}`);
  }, [f]);

  const set = <K extends keyof Filters>(k: K, v: Filters[K]) => setF((prev) => ({ ...prev, [k]: v }));
  const maps = useMemo(() => [...new Set(snap.servers.map((s) => s.map))].sort(), [snap]);
  const shown = useMemo(() => applyFilters(snap.servers, f), [snap, f]);
  const pinnedOnline = shown.filter((s) => pins.has(s.id));
  const online = new Set(snap.servers.map((s) => s.id));
  const q = f.q.trim().toLowerCase();
  const pinnedOffline = [...pins].filter(([id, name]) => !online.has(id) && (!q || name.toLowerCase().includes(q)));
  const rest = shown.filter((s) => !pins.has(s.id));
  const pinCount = pinnedOnline.length + pinnedOffline.length;
  const stale = snap.generatedAt > 0 && now - snap.generatedAt > STALE_MS;
  const activeCount = [f.map !== "", f.min !== 0 || f.max !== 64, f.notEmpty, f.notFull, f.sort !== "players"].filter(
    Boolean,
  ).length;

  function togglePin(id: string, name: string) {
    if (!props.loggedIn) return router.push("/login?next=/");
    const next = !pins.has(id);
    const apply = (on: boolean) =>
      setPins((prev) => {
        const m = new Map(prev);
        if (on) m.set(id, name);
        else m.delete(id);
        return m;
      });
    apply(next);
    startTransition(async () => {
      const r = await setPinned(id, next);
      if (!r.ok) {
        apply(!next);
        if (r.error === "login") router.push("/login?next=/");
        if (r.error === "limit") alert("You can pin up to 50 servers.");
      }
    });
  }

  const sortBy = (key: "players" | "name" | "map") =>
    set("sort", key === "players" ? (f.sort === "players" ? "players-asc" : "players") : key);
  const ariaSort = (key: SortKey | SortKey[]): "ascending" | "descending" | undefined => {
    const keys = Array.isArray(key) ? key : [key];
    if (!keys.includes(f.sort)) return undefined;
    return f.sort === "players" ? "descending" : "ascending";
  };
  const play = (s: ServerListing) => s.web && s.players < s.slots && router.push(`/play/${s.id}`);

  const row = (s: ServerListing) => {
    const full = s.players >= s.slots;
    const pinned = pins.has(s.id);
    return (
      <tr
        key={s.id}
        className={cx(css.srv, full && "full", selected === s.id && css.sel)}
        onClick={() => setSelected(s.id)}
        onDoubleClick={() => play(s)}
      >
        <td className={css.cPin}>
          <button
            type="button"
            className={css.pin}
            aria-pressed={pinned}
            aria-label={pinned ? `Unpin ${s.name}` : `Pin ${s.name} to the top`}
            title={props.loggedIn ? (pinned ? "Unpin" : "Pin to top") : "Log in to pin servers"}
            onClick={(e) => {
              e.stopPropagation();
              togglePin(s.id, s.name);
            }}
          >
            <PinIcon />
          </button>
        </td>
        <td className={css.cName}>
          <span className={css.nm}>
            <span>{s.name}</span>
            {s.password && <LockIcon aria-label="Password protected" role="img" />}
            {s.amxx && <i className={css.tag}>[AMXX]</i>}
            {s.tags.map((t) => (
              <i key={t} className={css.tag}>
                [{t}]
              </i>
            ))}
            {!s.web && <i className={cx(css.tag, css.warn)}>[desktop only]</i>}
          </span>
        </td>
        <td className={cx(css.cMap, "mono")}>{s.map}</td>
        <td className={cx(css.cLoc, css.loc)}>{s.region ?? "Unknown"}</td>
        <td className={css.cPl}>
          <span className={css.pl}>
            <b>
              {s.players}/{s.slots}
            </b>
            <span className="bar" aria-hidden="true">
              <i style={{ width: `${Math.round((s.players / s.slots) * 100)}%` }} />
            </span>
          </span>
        </td>
        <td className={css.act}>
          {full ? (
            <button type="button" className="btn sm" disabled>
              Full
            </button>
          ) : !s.web ? (
            <button type="button" className="btn sm" disabled title="This host has no web bridge yet">
              Play
            </button>
          ) : (
            <Link className="btn sm" href={`/play/${s.id}`} onClick={(e) => e.stopPropagation()}>
              Play
            </Link>
          )}
        </td>
      </tr>
    );
  };

  return (
    <>
      <h1 className="sr-only">Counter-Strike 1.6 servers</h1>
      <div className={css.filters} role="search">
        <label className={cx("search", css.search)}>
          <SearchIcon />
          <input
            className="field"
            type="search"
            placeholder="Search server name"
            aria-label="Search server name"
            value={f.q}
            onChange={(e) => set("q", e.target.value)}
          />
        </label>
        <button
          type="button"
          className={cx("btn", css.onlyPhone)}
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((v) => !v)}
        >
          Filters{activeCount ? ` (${activeCount})` : ""}
        </button>
        <div className={cx(css.more, moreOpen && css.open)}>
          <label className="chk" style={{ gap: 6 }}>
            <span className="lbl">Map:</span>
            <select className="field" value={f.map} onChange={(e) => set("map", e.target.value)}>
              <option value="">Any map</option>
              {maps.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          <details className="pop">
            <summary className="field">
              <span className="lbl">Players:</span>
              <span className="v">
                {f.min}–{f.max}
              </span>
              <ChevIcon />
            </summary>
            <div className="pop-body raised">
              <span className={css.pair}>
                <label className={css.pair}>
                  Min{" "}
                  <input
                    className="field"
                    type="number"
                    min={0}
                    max={64}
                    value={f.min}
                    onChange={(e) => set("min", Math.max(0, Math.min(64, Number(e.target.value) || 0)))}
                  />
                </label>
                <label className={css.pair}>
                  Max{" "}
                  <input
                    className="field"
                    type="number"
                    min={0}
                    max={64}
                    value={f.max}
                    onChange={(e) => set("max", Math.max(0, Math.min(64, Number(e.target.value) || 0)))}
                  />
                </label>
              </span>
              <button type="button" className="btn sm" onClick={() => setF((p) => ({ ...p, min: 0, max: 64 }))}>
                Any number
              </button>
            </div>
          </details>
          <label className="chk">
            <input type="checkbox" checked={f.notEmpty} onChange={(e) => set("notEmpty", e.target.checked)} />
            Not empty
          </label>
          <label className="chk">
            <input type="checkbox" checked={f.notFull} onChange={(e) => set("notFull", e.target.checked)} />
            Not full
          </label>
          <label className="chk" style={{ gap: 6 }}>
            <span className="lbl">Sort:</span>
            <select className="field" value={f.sort} onChange={(e) => set("sort", e.target.value as SortKey)}>
              <option value="players">Most players</option>
              <option value="players-asc">Fewest players</option>
              <option value="name">Name</option>
              <option value="map">Map</option>
            </select>
          </label>
          <button type="button" className="btn" onClick={() => void refresh()}>
            Refresh
          </button>
        </div>
      </div>

      {stale && (
        <p className="note err" style={{ margin: 0 }}>
          The server list has not updated for a while. Showing the last known state.
        </p>
      )}

      <div className={cx(css.tbl, "raised")}>
        <table className={css.servers}>
          <caption className="sr-only">Game servers, most players first</caption>
          <colgroup>
            <col className={css.cPin} />
            <col />
            <col className={css.cMap} />
            <col className={css.cLoc} />
            <col className={css.cPl} />
            <col className={css.cAct} />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Pinned</span>
              </th>
              <th scope="col" aria-sort={ariaSort("name")}>
                <button type="button" onClick={() => sortBy("name")}>
                  Server
                </button>
              </th>
              <th scope="col" aria-sort={ariaSort("map")}>
                <button type="button" onClick={() => sortBy("map")}>
                  Map
                </button>
              </th>
              <th scope="col">
                <span>Location</span>
              </th>
              <th scope="col" aria-sort={ariaSort(["players", "players-asc"])}>
                <button type="button" onClick={() => sortBy("players")}>
                  Players {f.sort === "players" ? "▼" : f.sort === "players-asc" ? "▲" : ""}
                </button>
              </th>
              <th scope="col">
                <span className="sr-only">Join</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {props.loggedIn && pinCount > 0 && (
              <tr className={css.grp}>
                <td colSpan={6}>
                  <span>
                    <PinIcon /> Pinned ({pinCount})
                  </span>
                </td>
              </tr>
            )}
            {pinnedOnline.map(row)}
            {pinnedOffline.map(([id, name]) => (
              <tr key={id} className={cx(css.srv, css.off)}>
                <td className={css.cPin}>
                  <button
                    type="button"
                    className={css.pin}
                    aria-pressed="true"
                    aria-label={`Unpin ${name}`}
                    onClick={() => togglePin(id, name)}
                  >
                    <PinIcon />
                  </button>
                </td>
                <td className={css.cName}>{name}</td>
                <td className={css.cMap}>offline</td>
                <td className={cx(css.cLoc, css.loc)} />
                <td className={css.cPl} />
                <td className={css.act} />
              </tr>
            ))}
            <tr className={css.grp}>
              <td colSpan={6}>All servers ({rest.length})</td>
            </tr>
            {rest.map(row)}
            {rest.length === 0 && (
              <tr className={css.none}>
                <td colSpan={6}>
                  {snap.servers.length === 0 ? "No servers are online right now." : "No servers match these filters."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
