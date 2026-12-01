import { BACKGROUND_INTERVAL_SECONDS, type BackgroundPhoto } from "@notes/schema";
import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMe } from "../auth/useAuth";
import {
  currentPhoto,
  nextShuffle,
  parseShuffleState,
  reconcile,
  type ShuffleState,
} from "./shuffle";
import { photoUrl } from "./useBackground";
import { useBackgroundInterval } from "./usePreferences";

/** How long one photo takes to fade into the next (the CSS animation `own-background-in`). */
const FADE_MS = 1000;

/**
 * Where she is in the shuffle, kept in this browser per account, so a reload or a new visit carries on
 * the same pass instead of starting a fresh one (which could show a photo again before the others).
 */
const storeKey = (userId: string) => `notes-background-shuffle:${userId}`;

function readStored(userId: string | undefined): ShuffleState | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(storeKey(userId));
    return raw ? parseShuffleState(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function writeStored(userId: string | undefined, state: ShuffleState | null): void {
  if (!userId || !state) return;
  try {
    localStorage.setItem(storeKey(userId), JSON.stringify(state));
  } catch {
    // storage blocked: the shuffle just starts afresh next time
  }
}

const reducedMotion = () =>
  window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** The photo on screen now, and the one that comes after it (planned ahead, so it can load first). */
interface Walk {
  now: ShuffleState | null;
  next: ShuffleState | null;
}

/** A layer on screen: a photo, and whether it fades in over the one below. */
interface Layer {
  id: string;
  key: number;
  fade: boolean;
}

/**
 * Her photos behind the pages (Settings, Background). With one photo it simply shows it. With two or more
 * it walks a shuffled order (shuffle.ts) and changes as often as she chose: each time she opens the app, or
 * after a time on screen, counted only while this tab is in view. The next photo is loaded before the
 * change, then fades in over the current one in about a second (at once with reduced motion), so the
 * background is never empty. Only the photo on screen and the next one are held.
 *
 * It fills its positioned parent; the page area sits on top of it.
 */
export function BackgroundLayers({ photos }: { photos: readonly BackgroundPhoto[] }) {
  const userId = useMe().data?.id;
  const interval = useBackgroundInterval();
  const ids = useMemo(() => photos.map((p) => p.id), [photos]);
  const idsRef = useRef(ids);
  idsRef.current = ids;

  // Opening the app is one step on from where she left off.
  const [walk, setWalk] = useState<Walk>(() => {
    const now = nextShuffle(readStored(userId), ids, Math.random);
    return { now, next: nextShuffle(now, ids, Math.random) };
  });

  // Photos added or removed: the walk follows. If the one on screen went, the next one comes up.
  useEffect(() => {
    setWalk((w) => {
      const on = currentPhoto(w.now);
      const now =
        on !== undefined && ids.includes(on)
          ? reconcile(w.now, ids, Math.random)
          : nextShuffle(w.now, ids, Math.random);
      if (now === w.now && w.next && ids.includes(currentPhoto(w.next) ?? "")) return w;
      return { now, next: nextShuffle(now, ids, Math.random) };
    });
  }, [ids]);

  useEffect(() => writeStored(userId, walk.now), [userId, walk.now]);

  const advance = useCallback(() => {
    setWalk((w) => {
      const now = w.next ?? nextShuffle(w.now, idsRef.current, Math.random);
      return { now, next: nextShuffle(now, idsRef.current, Math.random) };
    });
  }, []);

  // Load the next photo ahead of time: held here until it is shown, then let go for the one after.
  const nextId = currentPhoto(walk.next);
  const target = currentPhoto(walk.now);
  useEffect(() => {
    if (!nextId || nextId === target) return;
    const image = new Image();
    image.decoding = "async";
    image.src = photoUrl(nextId);
    // Let go of it (and so of the decoded picture) when the plan changes.
    return () => image.removeAttribute("src");
  }, [nextId, target]);

  // The change itself: the photo is loaded and decoded first, then laid over the current one.
  const [layers, setLayers] = useState<Layer[]>(() =>
    target ? [{ id: target, key: 0, fade: false }] : [],
  );
  const shown = layers.at(-1)?.id;
  const seq = useRef(1);
  const prune = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(prune.current), []);
  useEffect(() => {
    if (!target || target === shown) return;
    let cancelled = false;
    const image = new Image();
    image.src = photoUrl(target);
    image.decode().then(
      () => {
        if (cancelled) return;
        const fade = !reducedMotion();
        const layer = { id: target, key: seq.current++, fade };
        if (!fade) {
          setLayers([layer]);
          return;
        }
        setLayers((list) => [...list.slice(-1), layer]);
        // Once it has faded in, the one below is let go.
        clearTimeout(prune.current);
        prune.current = setTimeout(() => setLayers((list) => list.slice(-1)), FADE_MS + 150);
      },
      () => {
        // It could not be loaded: the photo on screen stays, and the next change tries the one after.
      },
    );
    return () => {
      cancelled = true;
    };
  }, [target, shown]);

  // The timer: only with two or more photos and a time chosen, and only while this tab is in view.
  const seconds = BACKGROUND_INTERVAL_SECONDS[interval];
  const several = ids.length > 1;
  useEffect(() => {
    if (seconds === null || !several) return;
    const full = seconds * 1000;
    let remaining = full;
    let startedAt = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = () => {
      startedAt = Date.now();
      timer = setTimeout(() => {
        timer = undefined;
        advance();
        remaining = full;
        start();
      }, remaining);
    };
    const pause = () => {
      if (timer === undefined) return;
      clearTimeout(timer);
      timer = undefined;
      remaining = Math.max(0, remaining - (Date.now() - startedAt));
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") pause();
      else if (timer === undefined) start();
    };
    if (document.visibilityState !== "hidden") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      if (timer !== undefined) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [seconds, several, advance]);

  return (
    <div
      aria-hidden
      data-testid="background-layers"
      data-photo={shown}
      className="pointer-events-none absolute inset-0 overflow-hidden print:hidden"
    >
      {layers.map((layer) => (
        <div
          key={layer.key}
          data-fade={layer.fade ? "true" : undefined}
          className="own-background own-background-layer"
          style={{ "--own-background": `url("${photoUrl(layer.id)}")` } as CSSProperties}
        />
      ))}
    </div>
  );
}
