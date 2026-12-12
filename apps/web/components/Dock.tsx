import Link from "next/link";
import type { Session } from "@/lib/session";

/** Right-hand column on every desktop page: friends, clan room, your clan. Hidden on phones. */
export function Dock({ session }: { session: Session | null }) {
  if (!session) {
    return (
      <aside className="dock raised" aria-label="Friends and chat">
        <div className="hdr">
          <span>Friends &amp; chat</span>
        </div>
        <div className="pad">
          <p className="empty" style={{ margin: 0 }}>
            Log in to see which friends are playing, chat with your clan and keep pinned servers on top.
          </p>
          <div style={{ display: "flex", gap: 6 }}>
            <Link className="btn primary" href="/login">
              Log in
            </Link>
            <Link className="btn" href="/register">
              Create account
            </Link>
          </div>
          <p className="empty" style={{ margin: 0 }}>
            You can play without an account. You will join as Guest with a random number.
          </p>
        </div>
      </aside>
    );
  }
  return (
    <aside className="dock raised" aria-label="Friends and chat">
      <div className="hdr">
        <span>
          Friends <span className="lbl">(0 online)</span>
        </span>
      </div>
      <div className="pad">
        <p className="empty" style={{ margin: 0 }}>
          No friends yet.
        </p>
      </div>
      <div className="hdr">
        <span>Clan room</span>
      </div>
      <div className="pad">
        <p className="empty" style={{ margin: 0 }}>
          Join a clan to get its private chat room here.
        </p>
      </div>
      <div className="hdr">
        <span>Your clan</span>
      </div>
      <div className="pad">
        <p className="empty" style={{ margin: 0 }}>
          Not in a clan.
        </p>
      </div>
    </aside>
  );
}
