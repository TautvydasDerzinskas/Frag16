import { guestNick } from "@outpost/protocol";
import type { Metadata } from "next";
import Link from "next/link";
import { Window } from "@/components/Window";
import { getSnapshot } from "@/lib/servers";
import { getSession } from "@/lib/session";

type Props = { params: Promise<{ serverId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { serverId } = await params;
  const s = (await getSnapshot()).servers.find((x) => x.id === serverId);
  return s
    ? {
        title: `${s.name} (${s.map})`,
        description: `Play Counter-Strike 1.6 on ${s.name} in your browser. ${s.players}/${s.slots} players on ${s.map}.`,
      }
    : { title: "Server offline", robots: { index: false } };
}

/** Temporary join dialog. The game screen itself is the next layout decision. */
export default async function PlayPage({ params }: Props) {
  const { serverId } = await params;
  const [session, snap] = await Promise.all([getSession(), getSnapshot()]);
  const s = snap.servers.find((x) => x.id === serverId);
  if (!s) {
    return (
      <Window title="Server offline">
        <p style={{ margin: 0 }}>This server is not online right now.</p>
        <div className="form">
          <div className="row">
            <Link className="btn" href="/">
              Back to servers
            </Link>
          </div>
        </div>
      </Window>
    );
  }
  const name = session?.account.nick ?? guestNick();
  return (
    <Window title={`Join ${s.name}`} wide>
      <dl className="kv">
        <dt>Map</dt>
        <dd className="mono">{s.map}</dd>
        <dt>Players</dt>
        <dd>
          {s.players}/{s.slots}
        </dd>
        <dt>Location</dt>
        <dd>{s.region ?? "Unknown"}</dd>
        <dt>Plugins</dt>
        <dd>{s.amxx ? "AMX Mod X" : "None"}</dd>
        <dt>You join as</dt>
        <dd>
          <b>{name}</b>
          {!session && (
            <span className="muted">
              {" "}
              · <Link href={`/login?next=/play/${s.id}`}>Log in</Link> to use your own name
            </span>
          )}
        </dd>
      </dl>
      <p className="note" style={{ margin: 0 }}>
        The in-browser game client is the next milestone, so Connect does nothing yet.
      </p>
      <div className="form">
        <div className="row">
          <Link className="btn" href="/">
            Back to servers
          </Link>
          <button className="btn primary lg" disabled>
            Connect
          </button>
        </div>
      </div>
    </Window>
  );
}
