import { Health, type Release } from "@notes/schema";
import { useQuery } from "@tanstack/react-query";
import { APP_VERSION } from "../../lib/version";

/** How often an open page asks which version is live. It also asks whenever she comes back to the tab. */
const EVERY_MS = 60_000;

async function liveVersion(): Promise<Health | null> {
  try {
    const res = await fetch("/healthz", { cache: "no-store" });
    if (!res.ok) return null;
    const parsed = Health.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    // Offline, or the server is restarting for the very update this is waiting for: ask again later.
    return null;
  }
}

export interface Update {
  /** The version that is live now. */
  version: string;
  /** What changed in it, when the server has notes for it. */
  release: Release | null;
}

/**
 * The update that went live while this page was open, or null. A page keeps running the build it loaded,
 * so when the server answers with another version than the one built into this page, a refresh is due.
 */
export function useUpdate(): Update | null {
  const query = useQuery({
    queryKey: ["live-version"],
    queryFn: liveVersion,
    refetchInterval: EVERY_MS,
    refetchOnWindowFocus: true,
    staleTime: 0,
    retry: false,
  });
  const live = query.data;
  if (!live || live.version === APP_VERSION) return null;
  return { version: live.version, release: live.release ?? null };
}
