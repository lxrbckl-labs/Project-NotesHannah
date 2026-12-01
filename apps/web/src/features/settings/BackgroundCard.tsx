import {
  BACKGROUND_INTERVALS,
  BACKGROUND_MAX_PHOTOS,
  type BackgroundInterval,
} from "@notes/schema";
import { ImagePlus, Trash2, X } from "lucide-react";
import { useRef, useState } from "react";
import { Button, IconButton } from "../../components/ui/button";
import { Card, CardTitle } from "../../components/ui/card";
import { ConfirmDialog } from "../../components/ui/dialog";
import { ProgressBar } from "../../components/ui/progress";
import { SegmentedControl } from "../../components/ui/segmented";
import {
  photoUrl,
  useAddBackgrounds,
  useBackgrounds,
  useRemoveBackground,
} from "../preferences/useBackground";
import { useBackgroundInterval, useSaveBackgroundInterval } from "../preferences/usePreferences";

const INTERVAL_LABELS: Record<BackgroundInterval, string> = {
  open: "Each time I open the app",
  "30s": "30 s",
  "1m": "1 min",
  "5m": "5 min",
  "15m": "15 min",
  "1h": "1 hour",
};

const INTERVAL_ITEMS = BACKGROUND_INTERVALS.map((value) => ({
  value,
  label: INTERVAL_LABELS[value],
}));

/**
 * Her own photos behind the pages, in place of the dotted grid. Up to BACKGROUND_MAX_PHOTOS, any picture of
 * any size: the app shrinks each one before saving. With two or more they take turns in a shuffled order,
 * as often as she chooses under "Change every". Photos and the choice follow her account to every device.
 */
export function BackgroundCard() {
  const background = useBackgrounds();
  const { add, progress } = useAddBackgrounds();
  const remove = useRemoveBackground();
  const interval = useBackgroundInterval();
  const saveInterval = useSaveBackgroundInterval();
  const input = useRef<HTMLInputElement>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const photos = background.data ?? [];
  const adding = progress !== null;
  const full = photos.length >= BACKGROUND_MAX_PHOTOS;
  return (
    <Card as="section" aria-labelledby="card-background" padding="lg" data-testid="background-card">
      <CardTitle
        id="card-background"
        title="Background"
        description={`Put your own photos behind the pages instead of the dots. Up to ${BACKGROUND_MAX_PHOTOS}, any size. With two or more, they take turns in a random order.`}
      />
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {photos.length === 0 ? (
          <div
            aria-hidden
            data-testid="background-preview"
            className="dot-grid h-20 w-32 shrink-0 rounded-control border border-border-strong bg-bg"
          />
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={input}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            aria-label="Choose background photos"
            data-testid="background-input"
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              // Clear the field, so picking the same files again still counts as a change.
              event.target.value = "";
              void add(files);
            }}
          />
          <Button
            variant="primary"
            disabled={adding || full}
            onClick={() => input.current?.click()}
          >
            <ImagePlus size={16} aria-hidden />
            {adding ? "Adding" : "Add photos"}
          </Button>
          {photos.length > 0 ? (
            <Button
              variant="ghostDanger"
              disabled={adding || remove.isPending}
              onClick={() => setConfirmAll(true)}
            >
              <Trash2 size={16} aria-hidden />
              Remove all
            </Button>
          ) : null}
          <span className="text-ui text-text-muted tabular-nums" data-testid="background-count">
            {photos.length} of {BACKGROUND_MAX_PHOTOS}
          </span>
        </div>
      </div>

      {progress ? (
        <ProgressBar
          className="mt-3"
          label="Adding your photos"
          value={progress.done}
          max={progress.total}
          showValue
        />
      ) : null}

      {photos.length > 0 ? (
        <ul
          aria-label="Your photos"
          className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5"
          data-testid="background-photos"
        >
          {photos.map((photo, i) => (
            <li
              key={photo.id}
              className="relative aspect-[4/3] overflow-hidden rounded-control border border-border-strong bg-surface-muted"
            >
              <img
                src={photoUrl(photo.id)}
                alt=""
                loading="lazy"
                decoding="async"
                className="size-full object-cover"
              />
              <IconButton
                label={`Remove photo ${i + 1}`}
                size="sm"
                variant="ghost"
                className="absolute top-1 right-1"
                disabled={remove.isPending}
                onClick={() => remove.mutate(photo.id)}
              >
                <X size={16} aria-hidden />
              </IconButton>
            </li>
          ))}
        </ul>
      ) : null}

      {photos.length > 0 ? (
        <div className="mt-5 border-t border-border pt-4" data-testid="background-interval">
          <p className="text-ui font-medium">Change every</p>
          <p className="mt-0.5 mb-3 text-ui text-text-muted">
            {photos.length === 1
              ? "Add another photo and they take turns."
              : interval === "open"
                ? "A new photo each time you open the app."
                : `A new photo after ${INTERVAL_LABELS[interval]} on screen, while the app is in view.`}
          </p>
          <SegmentedControl
            label="Change the background every"
            value={interval}
            onValueChange={(value) => saveInterval.mutate(value)}
            items={INTERVAL_ITEMS}
          />
        </div>
      ) : null}

      <p className="mt-3 text-caption text-text-muted">
        {photos.length === 0
          ? "Using the dotted background."
          : full
            ? `That is ${BACKGROUND_MAX_PHOTOS}, the most you can keep. Remove one to add another.`
            : "A soft veil in the page color sits over the photo, so titles stay readable."}
      </p>

      <ConfirmDialog
        open={confirmAll}
        onOpenChange={setConfirmAll}
        title="Remove all your photos?"
        description={`All ${photos.length === 1 ? "1 photo" : `${photos.length} photos`} go, and the dotted background comes back. This cannot be undone.`}
        confirmLabel="Remove all"
        danger
        busy={remove.isPending}
        onConfirm={() => {
          setConfirmAll(false);
          remove.mutate("all");
        }}
      />
    </Card>
  );
}
