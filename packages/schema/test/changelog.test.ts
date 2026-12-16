import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { compareVersions, RELEASES, Release, releaseFor, releasesUpTo } from "../src/index.js";

const root = JSON.parse(
  readFileSync(new URL("../../../package.json", import.meta.url), "utf8"),
) as { version: string };

describe("the changelog", () => {
  test("every entry is well formed, and they run newest first with no version twice", () => {
    for (const r of RELEASES) expect(Release.safeParse(r).success).toBe(true);
    for (let i = 1; i < RELEASES.length; i++) {
      expect(compareVersions(RELEASES[i - 1]?.version ?? "", RELEASES[i]?.version ?? "")).toBe(1);
    }
  });

  test("the version in package.json has an entry: a publish writes its notes first", () => {
    expect(releaseFor(root.version)).not.toBeNull();
  });

  test("a build shows only its own version and older ones", () => {
    expect(compareVersions("1.10.0", "1.9.9")).toBe(1);
    expect(compareVersions("1.3.0", "1.3.0")).toBe(0);
    expect(releasesUpTo("1.2.1").map((r) => r.version)).toEqual(["1.2.1", "1.2.0"]);
    expect(releasesUpTo("0.9.0")).toEqual([]);
  });
});
