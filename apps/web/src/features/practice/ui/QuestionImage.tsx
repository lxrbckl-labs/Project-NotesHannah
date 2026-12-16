import { ImageOff } from "lucide-react";
import { useState } from "react";
import { Sheet } from "../../../components/ui/sheet";
import { pageImageUrl } from "../../../lib/api";
import { ZoomableImage } from "../../documents/ui/ZoomableImage";
import type { ServedQuestion } from "../types";

export type QuestionImageSource = NonNullable<ServedQuestion["image"]>;

const ALT = "Figure for this question";
/**
 * The shape assumed for a page until its picture arrives: most of her pages are lecture slides. The
 * placeholder holds roughly the right space, so the question does not jump much when it loads.
 */
const GUESS = { width: 4, height: 3 };

/** Width over height of the part of the page shown: the region, or the whole page. */
export function shownRatio(
  page: { width: number; height: number },
  region?: QuestionImageSource["region"],
): number {
  const r = region ?? { x: 0, y: 0, width: 1, height: 1 };
  if (!(r.width > 0 && r.height > 0 && page.width > 0 && page.height > 0)) return 4 / 3;
  return (r.width * page.width) / (r.height * page.height);
}

/**
 * The page image a question comes with ("using the table below"): cropped to its region when it has
 * one, as wide as the column and never taller than about half the window. Tapping it opens it larger,
 * to zoom into small table text. It is loaded straight from the page's image address, the same way the
 * source viewer shows a page; it never stops her answering when it cannot load.
 */
export function QuestionImage({
  image,
  className = "",
}: {
  image: QuestionImageSource | undefined;
  className?: string;
}) {
  const [state, setState] = useState<{
    pageId: string;
    size: { width: number; height: number } | null;
    failed: boolean;
  } | null>(null);
  const [open, setOpen] = useState(false);
  if (!image) return null;
  // Reset when the page changes (the next question with the same component on screen).
  const now = state?.pageId === image.pageId ? state : null;
  const size = now?.size ?? null;
  const failed = now?.failed ?? false;
  const r = image.region ?? { x: 0, y: 0, width: 1, height: 1 };
  const ratio = shownRatio(size ?? GUESS, image.region);
  const src = pageImageUrl(image.pageId);

  if (failed) {
    return (
      <div
        className={`flex items-center gap-2 rounded-card border border-dashed border-border bg-surface-muted px-3.5 py-3 text-ui text-text-muted ${className}`}
        data-testid="question-image-failed"
      >
        <ImageOff aria-hidden className="size-4 shrink-0" />
        The figure for this question could not load.
      </div>
    );
  }

  return (
    <figure className={className} data-testid="question-image">
      <button
        type="button"
        className="mx-auto block cursor-zoom-in rounded-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-default"
        // As wide as the column, but no taller than half the window: the width follows from the shape.
        style={{ width: `min(100%, calc(50dvh * ${ratio}))` }}
        disabled={!size}
        aria-label="Open the figure larger"
        onClick={() => setOpen(true)}
      >
        <span
          className={`relative block w-full overflow-hidden rounded-card border border-border ${size ? "bg-white" : "animate-pulse bg-surface-muted"}`}
          style={{ aspectRatio: String(ratio) }}
        >
          <img
            src={src}
            alt={ALT}
            draggable={false}
            onLoad={(e) => {
              const el = e.currentTarget;
              setState({
                pageId: image.pageId,
                size: { width: el.naturalWidth || 1, height: el.naturalHeight || 1 },
                failed: false,
              });
            }}
            onError={() => setState({ pageId: image.pageId, size: null, failed: true })}
            className={`absolute max-w-none select-none ${size ? "" : "opacity-0"}`}
            // The page is scaled so the region fills the frame (as a document's cropped image does).
            style={{
              width: `${100 / r.width}%`,
              left: `${(-r.x / r.width) * 100}%`,
              top: `${(-r.y / r.height) * 100}%`,
            }}
          />
        </span>
      </button>
      {size && (
        <Sheet open={open} onOpenChange={setOpen} title={ALT} placement="center" wide flush>
          <div className="px-5 pb-5">
            <ZoomableImage
              src={src}
              width={size.width}
              height={size.height}
              alt={ALT}
              region={image.region}
              focusRegion={!!image.region}
              testId="question-image-zoom"
            />
          </div>
        </Sheet>
      )}
    </figure>
  );
}
