"use client";

// The admin command bar (F2; design/admin-menu.html, option C), top centre over the game. What it shows comes from
// lib/game/match/adminBar; its keys come from the overlay's key handler, which has the keyboard while it's open, so
// this screen only draws, and takes clicks and the search box's typing.
import { type FocusEvent as ReactFocusEvent, useEffect, useId, useRef } from "react";
import type { PlayerSource } from "@/lib/game/engine/players";
import {
  type Bar,
  type BarItem,
  type BarStep,
  barView,
  type BarView,
  choose,
  GROUP_NAMES,
  itemsOf,
  levelOf,
  selectedOf,
  titleOf,
  typing,
  up,
  withQuery,
} from "@/lib/game/match/adminBar";
import type { MatchStore } from "@/lib/game/match/store";
import { useMatch } from "@/lib/game/match/useMatch";
import { ShieldIcon } from "./icons";
import { teamClass } from "./teams";
import css from "./AdminBar.module.scss";

/** What the bar shows now: the plugin's lists, with names from the client and teams and kills from the scoreboard. */
export function useBarView(store: MatchStore, players: PlayerSource | undefined): BarView {
  const admin = useMatch(store, (s) => s.admin);
  const scores = useMatch(store, (s) => s.players);
  return barView(admin, players?.read() ?? [], scores);
}

/** The label with the part the search found in bold. */
function Found({ item }: { item: BarItem }) {
  if (!item.match) return <>{item.label}</>;
  const [from, to] = item.match;
  return (
    <>
      {item.label.slice(0, from)}
      <b>{item.label.slice(from, to)}</b>
      {item.label.slice(to)}
    </>
  );
}

type Section = { name: string | null; items: { item: BarItem; index: number }[] };

/** The search's groups, each under its name; a level's items in one. */
function sections(items: readonly BarItem[]): Section[] {
  const out: Section[] = [];
  items.forEach((item, index) => {
    const name = item.group ? GROUP_NAMES[item.group] : null;
    const last = out[out.length - 1];
    if (last && last.name === name) last.items.push({ item, index });
    else out.push({ name, items: [{ item, index }] });
  });
  return out;
}

function Keys({ bar, groups }: { bar: Bar; groups: number }) {
  const level = levelOf(bar);
  if (level.kind === "code")
    return (
      <div className={css.keys}>
        <span>
          <kbd>Enter</kbd>send
        </span>
        <span>
          <kbd>Esc</kbd>close
        </span>
      </div>
    );
  if (level.kind === "search") {
    return (
      <div className={css.keys}>
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd>choose
        </span>
        <span>
          <kbd>Enter</kbd>open
        </span>
        {groups > 1 && (
          <span>
            <kbd>Tab</kbd>next group
          </span>
        )}
        <span className={css.end}>
          <kbd>Esc</kbd>
          {bar.query ? "clear" : "close"}
        </span>
        <span>
          <kbd>F2</kbd>close
        </span>
      </div>
    );
  }
  return (
    <div className={css.keys}>
      <span>
        Press a key, or <kbd>↑</kbd>
        <kbd>↓</kbd> and <kbd>Enter</kbd>
      </span>
      <span className={css.end}>
        <kbd>Esc</kbd>back
      </span>
      <span>
        <kbd>F2</kbd>close
      </span>
    </div>
  );
}

type Props = {
  store: MatchStore;
  players: PlayerSource | undefined;
  bar: Bar;
  /** A click, a hover or the box's typing: the bar after it, and any commands to run. */
  onStep: (step: BarStep) => void;
};

export function AdminBar({ store, players, bar, onStep }: Props) {
  const view = useBarView(store, players);
  const items = itemsOf(bar, view);
  const selected = selectedOf(bar, items);
  const title = titleOf(bar, view);
  const level = levelOf(bar);
  const box = typing(bar);
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const groups = sections(items);
  const levelKey = JSON.stringify(level);

  // The box has the focus while it shows; on a player's or a map's level the bar itself does. It keeps it while the
  // bar is open, so typing always lands in the box.
  const refocus = () => (box ? input.current : panel.current)?.focus({ preventScroll: true });
  useEffect(refocus, [box, levelKey]);
  const keepFocus = (e: ReactFocusEvent) => {
    if (!panel.current?.contains(e.relatedTarget as Node | null))
      requestAnimationFrame(() => {
        if (panel.current) refocus();
      });
  };
  // The item chosen stays in sight as the arrows move through a long list.
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [selected, levelKey]);

  const optionId = (index: number) => `${id}-option-${index}`;
  const found =
    level.kind === "search" && bar.query.trim()
      ? `${items.length} found`
      : level.kind === "search"
        ? view.loaded
          ? `${view.players.length} ${view.players.length === 1 ? "player" : "players"} · ${view.maps.length} maps`
          : "Loading…"
        : "";

  return (
    // The bar keeps focus while it's open (keepFocus); its keys come from the game's overlay, not from this element.
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      ref={panel}
      className={css.bar}
      role="dialog"
      aria-label={level.kind === "code" ? "Join the admins" : "Admin menu"}
      tabIndex={-1}
      onBlur={keepFocus}
      data-admin-bar
    >
      {title === null ? (
        <label className={css.box}>
          <ShieldIcon />
          <input
            ref={input}
            role="combobox"
            aria-expanded
            aria-controls={`${id}-list`}
            aria-activedescendant={items.length ? optionId(selected) : undefined}
            aria-autocomplete="list"
            value={bar.query}
            onChange={(e) => onStep({ bar: withQuery(bar, e.target.value), take: true })}
            placeholder={level.kind === "code" ? "Invite code" : "Find a player, a map or a command"}
            aria-label={level.kind === "code" ? "Invite code" : "Find a player, a map or a command"}
            maxLength={level.kind === "code" ? 16 : 32}
            spellCheck={false}
            autoComplete="off"
            autoCapitalize={level.kind === "code" ? "characters" : "off"}
          />
          {found && <small>{found}</small>}
        </label>
      ) : (
        <div className={css.head}>
          <button
            type="button"
            className={css.back}
            aria-label="Back"
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => onStep({ bar: up(bar, view), take: true })}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m14.5 6-6 6 6 6" />
            </svg>
          </button>
          <span className={css.title}>
            <b className={teamClass(title.team)}>{title.label}</b>
            {title.detail && <small>{title.detail}</small>}
          </span>
        </div>
      )}
      {level.kind === "search" && bar.picked.length > 0 && (
        <div className={css.tray}>
          <small>Next vote</small>
          {bar.picked.map((map) => (
            <span key={map} className={css.picked}>
              {map}
            </span>
          ))}
        </div>
      )}
      <div ref={list} id={`${id}-list`} className={css.items} role="listbox" aria-label={title?.label ?? "Results"}>
        {groups.map((section, n) => (
          <div key={section.name ?? n} role="group" aria-label={section.name ?? undefined}>
            {section.name && (
              <div className={css.group} aria-hidden="true">
                {section.name}
              </div>
            )}
            {section.items.map(({ item, index }) => {
              const note = item.does.kind === "none";
              return (
                // A listbox with aria-activedescendant: focus stays in the search box, which takes the arrow keys and
                // Enter, so the options themselves are neither focusable nor keyed.
                // oxlint-disable-next-line jsx-a11y/interactive-supports-focus, jsx-a11y/click-events-have-key-events
                <div
                  key={item.id}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === selected}
                  aria-disabled={note || undefined}
                  className={`${css.item} ${note ? css.note : ""} ${item.harsh ? css.harsh : ""}`}
                  onPointerDown={(e) => e.preventDefault()}
                  onPointerMove={() => {
                    if (index !== selected) onStep({ bar: { ...bar, selected: index }, take: true });
                  }}
                  onClick={() => onStep(choose(bar, item, view))}
                >
                  {item.key && <kbd>{item.key}</kbd>}
                  <span
                    className={`${css.label} ${item.group === "maps" ? css.map : ""} ${teamClass(item.team) ?? ""}`}
                  >
                    <Found item={item} />
                  </span>
                  {item.detail && <small className={css.detail}>{item.detail}</small>}
                  {index === selected && !note && !item.key && <kbd className={css.enter}>Enter</kbd>}
                </div>
              );
            })}
          </div>
        ))}
        {!items.length && (
          <div className={css.empty}>{view.loaded ? `Nothing matches “${bar.query.trim()}”.` : "Loading…"}</div>
        )}
      </div>
      <Keys bar={bar} groups={groups.filter((s) => s.name).length} />
    </div>
  );
}
