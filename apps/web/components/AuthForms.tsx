"use client";

import { useActionState } from "react";
import { login, register, setNick } from "@/actions/auth";

function Msg({ state }: { state: { error?: string; ok?: string } | undefined }) {
  if (state?.error)
    return (
      <p className="note err" role="alert" style={{ margin: 0 }}>
        {state.error}
      </p>
    );
  if (state?.ok)
    return (
      <p className="note ok" role="status" style={{ margin: 0 }}>
        {state.ok}
      </p>
    );
  return null;
}

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <form action={action} className="form">
      <Msg state={state} />
      <input type="hidden" name="next" value={next} />
      <label>
        Email
        <input
          className="field wide"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state?.values?.email}
        />
      </label>
      <label>
        Password
        <input className="field wide" name="password" type="password" autoComplete="current-password" required />
      </label>
      <div className="row">
        <button className="btn primary lg" disabled={pending}>
          {pending ? "Logging in…" : "Log in"}
        </button>
      </div>
    </form>
  );
}

export function RegisterForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(register, undefined);
  return (
    <form action={action} className="form">
      <Msg state={state} />
      <input type="hidden" name="next" value={next} />
      <label>
        Email
        <input
          className="field wide"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state?.values?.email}
        />
      </label>
      <label>
        In-game name
        <input
          className="field wide"
          name="nick"
          autoComplete="username"
          required
          minLength={3}
          maxLength={24}
          defaultValue={state?.values?.nick}
        />
        <span className="hint">
          3–24 characters: letters, digits, spaces and _ . - [ ] ( ) ! * | ~ ^ : = +. You can change it later.
        </span>
      </label>
      <label>
        Password
        <input
          className="field wide"
          name="password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
        />
        <span className="hint">At least 8 characters.</span>
      </label>
      <div className="row">
        <button className="btn primary lg" disabled={pending}>
          {pending ? "Creating…" : "Create account"}
        </button>
      </div>
    </form>
  );
}

export function NickForm({ current }: { current: string }) {
  const [state, action, pending] = useActionState(setNick, undefined);
  return (
    <form action={action} className="form">
      <Msg state={state} />
      <label>
        In-game name
        <input
          className="field wide"
          name="nick"
          required
          minLength={3}
          maxLength={24}
          defaultValue={state?.values?.nick ?? current}
        />
        <span className="hint">
          Shown in game, on leaderboards and to friends. Guests play as Guest plus a random number.
        </span>
      </label>
      <div className="row">
        <button className="btn primary" disabled={pending}>
          {pending ? "Saving…" : "Save name"}
        </button>
      </div>
    </form>
  );
}
