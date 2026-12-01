import {
  BACKGROUND_MAX_EDGE,
  BACKGROUND_MAX_PHOTOS,
  type BackgroundPhoto,
  BackgroundPhotos,
} from "@notes/schema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { useToast } from "../../components/ui/toast";
import { appHttp } from "../../lib/api";

export const backgroundsKey = ["backgrounds"] as const;

/** Where a photo is served from. Its id is new for every photo, so the address never shows another one. */
export const photoUrl = (id: string) => `/api/me/backgrounds/${id}`;

/** Her background photos, oldest first; empty when she has none. */
export function useBackgrounds() {
  return useQuery({
    queryKey: backgroundsKey,
    queryFn: async () => BackgroundPhotos.parse(await appHttp.get("/me/backgrounds")).photos,
    staleTime: 5 * 60_000,
  });
}

/**
 * Any picture, any size: it is drawn at most BACKGROUND_MAX_EDGE pixels on its longer side and saved
 * as a JPEG here in the browser, so what travels is small however large the original was.
 */
export async function shrinkPicture(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error("That file could not be read as a picture. Try a JPEG or PNG.");
  try {
    const scale = Math.min(1, BACKGROUND_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("This browser could not prepare the picture.");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.86));
    if (!blob) throw new Error("This browser could not prepare the picture.");
    return blob;
  } finally {
    bitmap.close();
  }
}

/** Send one shrunk photo; the answer is the whole list as it is now. */
async function sendPhoto(body: Blob): Promise<BackgroundPhoto[]> {
  let res: Response;
  try {
    res = await fetch("/api/me/backgrounds", {
      method: "POST",
      credentials: "same-origin",
      body,
      headers: { "Content-Type": "application/octet-stream" },
    });
  } catch {
    throw new Error("Could not reach the server. Check your connection and try again.");
  }
  const json: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message = (json as { error?: { message?: string } } | null)?.error?.message;
    throw new Error(message ?? "The photo could not be saved. Try again.");
  }
  return BackgroundPhotos.parse(json).photos;
}

/** How far an add has got: `done` of `total` sent (failed ones count as done). */
export interface AddProgress {
  total: number;
  done: number;
}

const photos = (n: number) => (n === 1 ? "1 photo" : `${n} photos`);

/**
 * Add photos: each is shrunk and sent on its own, one after another, so one that fails does not lose the
 * rest (the failure gets its own toast). Never more than the room left under BACKGROUND_MAX_PHOTOS; the
 * ones past that are not sent, and she is told how many.
 */
export function useAddBackgrounds() {
  const client = useQueryClient();
  const toast = useToast();
  const [progress, setProgress] = useState<AddProgress | null>(null);
  const busy = useRef(false);
  const add = useCallback(
    async (files: readonly File[]) => {
      if (busy.current || files.length === 0) return;
      busy.current = true;
      try {
        const have = client.getQueryData<BackgroundPhoto[]>(backgroundsKey)?.length ?? 0;
        const room = Math.max(0, BACKGROUND_MAX_PHOTOS - have);
        const sending = files.slice(0, room);
        const left = files.length - sending.length;
        if (left > 0) {
          toast.error(
            new Error(
              room === 0
                ? `You already have ${BACKGROUND_MAX_PHOTOS} photos, the most you can keep. Remove one to add another.`
                : `You can keep ${BACKGROUND_MAX_PHOTOS} photos, so ${photos(left)} ${left === 1 ? "was" : "were"} not added.`,
            ),
          );
        }
        if (sending.length === 0) return;
        let added = 0;
        setProgress({ total: sending.length, done: 0 });
        for (const [i, file] of sending.entries()) {
          try {
            const list = await sendPhoto(await shrinkPicture(file));
            client.setQueryData(backgroundsKey, list);
            added++;
          } catch (error) {
            const why = error instanceof Error ? error.message : "It could not be saved.";
            toast.error(new Error(file.name ? `${file.name}: ${why}` : why));
          }
          setProgress({ total: sending.length, done: i + 1 });
        }
        if (added > 0) toast.success(`${photos(added)} added.`);
      } finally {
        busy.current = false;
        setProgress(null);
      }
    },
    [client, toast],
  );
  return { add, progress };
}

/** Remove one photo by its id, or all of them with "all". */
export function useRemoveBackground() {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: async (which: string) => {
      // The small client reads no body: what is left is worked out here, and the list fetched again after.
      await appHttp.del(which === "all" ? "/me/backgrounds" : `/me/backgrounds/${which}`);
      const before = client.getQueryData<BackgroundPhoto[]>(backgroundsKey) ?? [];
      return which === "all" ? [] : before.filter((p) => p.id !== which);
    },
    onSuccess: (list, which) => {
      client.setQueryData(backgroundsKey, list);
      void client.invalidateQueries({ queryKey: backgroundsKey });
      toast.success(which === "all" ? "All your photos removed." : "Photo removed.");
    },
    onError: (error) => {
      void client.invalidateQueries({ queryKey: backgroundsKey });
      toast.error(error);
    },
  });
}
