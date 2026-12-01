import { REFERENCE_SITES, type ReferenceSite, siteSearchUrl } from "@notes/schema";

/**
 * The outside reference sites the app knows by name. The data lives in `@notes/schema`
 * (REFERENCE_SITES) so the web app and the agents read the same list; the References page draws
 * a card for each entry, so another site is one more entry there and no new screen code.
 */
export interface BuiltInResource extends ReferenceSite {
  /** Their search for some words, or null when the site has no search address. */
  searchUrl: ((words: string) => string) | null;
}

export const BUILT_IN_RESOURCES: readonly BuiltInResource[] = REFERENCE_SITES.map((site) => ({
  ...site,
  searchUrl: site.searchPattern ? (words: string) => siteSearchUrl(site, words) : null,
}));

/** A built-in site with a search, and what that search goes by. */
export type SearchableResource = BuiltInResource & {
  searchUrl: (words: string) => string;
  searchBy: "condition" | "drug";
};

/**
 * The sites with a search, in registry order: what search results and concept pages offer beside
 * her own matches. A third site with a search is one more registry entry, and shows up here.
 */
export const SEARCHABLE_RESOURCES: readonly SearchableResource[] = BUILT_IN_RESOURCES.filter(
  (r): r is SearchableResource => r.searchUrl !== null && r.searchBy !== null,
);

/** The built-in site an address is on, or undefined. */
export function resourceForUrl(url: string): BuiltInResource | undefined {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return undefined;
  }
  return BUILT_IN_RESOURCES.find((r) => r.hosts.includes(host));
}

/**
 * The words of a link that runs a site's search for something she typed, under search results:
 * what the site's search goes by, and that she has to be signed in, said in the link itself.
 */
export function outsideSearchLabel(site: BuiltInResource, words: string): string {
  if (site.searchBy === "condition") {
    return `Guidelines on ${site.name} for “${words}” (their search goes by condition)`;
  }
  const notes = [
    site.searchBy === "drug" ? "drug names" : null,
    site.needsSignIn ? "needs your sign-in" : null,
  ]
    .filter(Boolean)
    .join("; ");
  return `Look up “${words}” on ${site.name}${notes ? ` (${notes})` : ""}`;
}

/** The words of a concept page's link to a site, for the words chosen for that site. */
export function lookupLabel(site: BuiltInResource, words: string): string {
  if (site.searchBy === "condition") return `Guidelines for ${words} on ${site.name}`;
  return `Look up ${words} on ${site.name}${site.needsSignIn ? " (needs your sign-in)" : ""}`;
}
