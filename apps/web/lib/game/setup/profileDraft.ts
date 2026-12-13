// The profile editor's form (design/play-profiles.html; password field P2): what it starts with, what's wrong with
// it, and the password it keeps. Pure, so it is unit tested.
import {
  type Avatar,
  freeColour,
  nameTaken,
  NO_PASSWORD,
  type Password,
  passwordProblem,
  type PlayerProfile,
} from "./profiles";
import { nameProblem } from "./setup";

export type ProfileDraft = {
  name: string;
  avatar: Avatar;
  /** The password field: the kept password, or what's typed. Empty for none. */
  password: string;
  /** "Ask each time I play instead of keeping it": the password is typed at each Play and never kept. */
  ask: boolean;
  /** A new profile copies the current profile's spray, crosshair and graphics instead of taking the defaults. */
  copy: boolean;
};

/** A new profile's form: no name yet, initials on a colour no other profile has, no password. */
export function newDraft(profiles: readonly PlayerProfile[]): ProfileDraft {
  return {
    name: "",
    avatar: { kind: "initials", colour: freeColour(profiles) },
    password: "",
    ask: false,
    copy: false,
  };
}

/** The form for a profile kept already. */
export function editDraft(profile: PlayerProfile): ProfileDraft {
  return {
    name: profile.setup.name,
    avatar: profile.avatar,
    password: profile.password.kind === "saved" ? profile.password.value : "",
    ask: profile.password.kind === "ask",
    copy: false,
  };
}

export type DraftCheck = {
  /** Why the name can't be used. */
  name?: string;
  /** Another profile has the name: allowed, but the server would rename one of the two playing at once. */
  taken: boolean;
  /** Why the password can't be kept. */
  password?: string;
  ok: boolean;
};

/** What's wrong with the form; `id` is the profile edited, which may keep its own name. */
export function checkDraft(draft: ProfileDraft, profiles: readonly PlayerProfile[], id?: string): DraftCheck {
  const name = nameProblem(draft.name);
  const password = draft.ask || draft.password === "" ? undefined : passwordProblem(draft.password);
  return {
    name,
    taken: name === undefined && nameTaken(profiles, draft.name, id),
    password,
    ok: name === undefined && password === undefined,
  };
}

/** The password the form keeps: asked each time, the one typed, or none for an empty field. */
export function draftPassword(draft: ProfileDraft): Password {
  if (draft.ask) return { kind: "ask" };
  return draft.password === "" ? NO_PASSWORD : { kind: "saved", value: draft.password };
}

/**
 * Whether a password sent from the page at `url` crosses a network unencrypted: a plain http:// page, whose
 * WebSocket to Frag16 Server is ws://, other than on this computer.
 */
export function sentInClear(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    if (protocol !== "http:") return false;
    return !(hostname === "localhost" || hostname === "[::1]" || hostname.startsWith("127."));
  } catch {
    return false;
  }
}
