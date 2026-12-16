// The join form's password stays separate from PlaySetup, which can be copied to another profile.
import { NO_PASSWORD, type Password, passwordProblem } from "./profiles";

export type PlayPassword = { value: string; remember: boolean };

function openPassword(password: Password): PlayPassword {
  return password.kind === "saved" ? { value: password.value, remember: true } : { value: "", remember: false };
}

/** Only an explicit edit changes storage. Switching profiles can discard an invalid draft, never save it. */
export function playPassword(current: Password, draft?: PlayPassword) {
  const field = draft ?? openPassword(current);
  const problem = field.value === "" ? undefined : passwordProblem(field.value);
  const send = problem || !field.value ? undefined : field.value;
  let keep: Password | undefined;
  if (draft) {
    if (!field.remember || !field.value) {
      // A one-time entry leaves an existing "ask" or "none" preference alone.
      if (current.kind === "saved") keep = NO_PASSWORD;
    } else if (send && (current.kind !== "saved" || current.value !== send)) {
      keep = { kind: "saved", value: send };
    }
  }
  return { field, problem, send, keep };
}
