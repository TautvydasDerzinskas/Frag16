import { ServerBrowser } from "@/components/ServerBrowser";
import { parseFilters } from "@/lib/filters";
import { getFavorites, getSnapshot } from "@/lib/servers";
import { getSession } from "@/lib/session";

export default async function ServersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [session, snapshot, params] = await Promise.all([getSession(), getSnapshot(), searchParams]);
  const favorites = session ? await getFavorites(session.account.id) : [];
  return (
    <ServerBrowser
      initial={snapshot}
      favorites={favorites}
      loggedIn={!!session}
      initialFilters={parseFilters(params)}
    />
  );
}
