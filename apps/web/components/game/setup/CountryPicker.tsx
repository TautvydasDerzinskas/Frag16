"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { COUNTRIES, COUNTRY_REGIONS, filterCountryOptions, type CountryRegion } from "@/lib/game/country";
import { HiddenFlagIcon } from "../overlay/icons";
import flags from "../overlay/Flags.module.scss";
import css from "./CountryPicker.module.scss";

type Choice = { value: string; kind: "automatic" | "hidden" | "country"; name: string };

const VISIBILITY_CHOICES: readonly Choice[] = [
  { value: "auto", kind: "automatic", name: "Automatic" },
  { value: "hidden", kind: "hidden", name: "Hidden" },
];

function ChoiceIcon({ choice }: { choice: Choice }) {
  if (choice.kind === "automatic") {
    return (
      <svg className={css.autoIcon} viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="7.5" />
        <path d="M2.8 10h14.4M10 2.5a11 11 0 0 1 0 15M10 2.5a11 11 0 0 0 0 15" />
      </svg>
    );
  }
  if (choice.kind === "hidden") {
    return (
      <span className={css.hiddenFlag}>
        <HiddenFlagIcon />
      </span>
    );
  }
  return <span className={flags.flag} data-country={choice.value} aria-hidden="true" />;
}

export function CountryPicker({
  value,
  onChange,
  describedBy,
}: {
  value: string;
  onChange: (value: string) => void;
  describedBy?: string;
}) {
  const id = useId();
  const picker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [region, setRegion] = useState<CountryRegion>("All");
  const [active, setActive] = useState(0);
  const countries = useMemo(() => filterCountryOptions(query, region), [query, region]);
  const choices = useMemo(
    () => [
      ...VISIBILITY_CHOICES,
      ...countries.map((country) => ({ value: country.code, kind: "country" as const, name: country.name })),
    ],
    [countries],
  );
  const activeChoice = choices[active];
  const currentName =
    value === "auto" ? "Automatic" : value === "hidden" ? "Hidden" : (COUNTRIES.get(value) ?? "Choose a flag");
  const activeId = `${id}-option-${active}`;

  useEffect(() => {
    if (open) searchInput.current?.focus();
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId, open]);

  useEffect(() => {
    if (!open) return;
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !picker.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const dismissOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("keydown", dismissOnEscape);
    return () => document.removeEventListener("keydown", dismissOnEscape);
  }, [open]);

  const choose = (choice: Choice) => {
    onChange(choice.value);
    setOpen(false);
    setQuery("");
    setRegion("All");
    trigger.current?.focus();
  };

  const moveActive = (direction: -1 | 1) => {
    setActive((index) => (index + direction + choices.length) % choices.length);
  };

  return (
    <div ref={picker} className={css.picker}>
      <span id={`${id}-label`} className={css.label}>
        Scoreboard flag
      </span>
      <button
        ref={trigger}
        type="button"
        className={css.trigger}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        aria-describedby={describedBy}
        onClick={() => {
          if (!open) {
            const selected = choices.findIndex((choice) => choice.value === value);
            setActive(selected < 0 ? 0 : selected);
          }
          setOpen(!open);
        }}
      >
        {value === "auto" ? (
          <ChoiceIcon choice={VISIBILITY_CHOICES[0]!} />
        ) : value === "hidden" ? (
          <ChoiceIcon choice={VISIBILITY_CHOICES[1]!} />
        ) : COUNTRIES.has(value) ? (
          <span className={flags.flag} data-country={value} aria-hidden="true" />
        ) : null}
        <span id={`${id}-value`} className={css.selectedName}>
          {currentName}
        </span>
        <svg className={css.chevron} viewBox="0 0 10 10" aria-hidden="true">
          <path d="m1 3 4 4 4-4" />
        </svg>
      </button>
      {open && (
        <div id={`${id}-panel`} className={css.panel} role="group" aria-label="Scoreboard flag picker">
          <label className={css.searchLabel} htmlFor={`${id}-search`}>
            Find a country
          </label>
          <input
            ref={searchInput}
            id={`${id}-search`}
            className={css.search}
            type="search"
            value={query}
            placeholder="Search countries, codes, or capitals"
            autoComplete="off"
            onChange={(event) => {
              const nextQuery = event.currentTarget.value;
              setQuery(nextQuery);
              setActive(nextQuery.trim() && filterCountryOptions(nextQuery, region).length > 0 ? 2 : 0);
            }}
            role="combobox"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls={`${id}-options`}
            aria-activedescendant={activeChoice ? activeId : undefined}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown") {
                event.preventDefault();
                moveActive(1);
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                moveActive(-1);
              } else if (event.key === "Enter" && activeChoice) {
                event.preventDefault();
                choose(activeChoice);
              }
            }}
          />
          <div className={css.regions} role="group" aria-label="Filter by region">
            {COUNTRY_REGIONS.map((choice) => (
              <button
                key={choice}
                type="button"
                aria-pressed={region === choice}
                onClick={() => {
                  setRegion(choice);
                  setActive(query.trim() && filterCountryOptions(query, choice).length > 0 ? 2 : 0);
                }}
              >
                {choice}
              </button>
            ))}
          </div>
          <div className={css.resultCount} aria-live="polite">
            {countries.length} {countries.length === 1 ? "country" : "countries"}
          </div>
          <div id={`${id}-options`} className={css.options} role="listbox" aria-label="Flag choices">
            <div className={css.choiceGroup} role="group" aria-label="Visibility">
              {VISIBILITY_CHOICES.map((choice, index) => (
                <button
                  key={choice.value}
                  id={`${id}-option-${index}`}
                  type="button"
                  tabIndex={-1}
                  className={`${css.option} ${css.specialOption}`}
                  data-active={active === index}
                  role="option"
                  aria-selected={value === choice.value}
                  onMouseMove={() => setActive(index)}
                  onClick={() => choose(choice)}
                >
                  <ChoiceIcon choice={choice} />
                  <span className={css.optionCopy}>
                    <b>{choice.name}</b>
                    <small>
                      {choice.kind === "automatic" ? "Estimate from your connection" : "Don't show a country"}
                    </small>
                  </span>
                </button>
              ))}
            </div>
            <div className={css.countryGroup} role="group" aria-label="Countries">
              <span className={css.groupTitle}>Countries</span>
              {countries.length > 0 ? (
                <div className={css.countryOptions}>
                  {countries.map((country, index) => {
                    const optionIndex = index + VISIBILITY_CHOICES.length;
                    const choice: Choice = {
                      value: country.code,
                      kind: "country",
                      name: country.name,
                    };
                    return (
                      <button
                        key={country.code}
                        id={`${id}-option-${optionIndex}`}
                        type="button"
                        tabIndex={-1}
                        className={css.option}
                        data-active={active === optionIndex}
                        role="option"
                        aria-selected={value === country.code}
                        onMouseMove={() => setActive(optionIndex)}
                        onClick={() => choose(choice)}
                      >
                        <ChoiceIcon choice={choice} />
                        <span className={css.optionName}>{country.name}</span>
                        <small className={css.countryCode}>{country.code}</small>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className={css.empty}>No matching countries. Try another name or region.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
