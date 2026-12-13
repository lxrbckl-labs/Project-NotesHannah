import { REQUEST_LIMITS, type RequestAttachment } from "@notes/schema";
import { CircleAlert, CircleCheck, FileImage, Paperclip, RotateCw, Upload, X } from "lucide-react";
import { type DragEvent, useId, useRef, useState, useSyncExternalStore } from "react";
import { Chip } from "../../../components/ui/badge";
import { Button, IconButton } from "../../../components/ui/button";
import { ProgressBar } from "../../../components/ui/progress";
import { formatBytes } from "../../../lib/messages";
import { ACCEPT } from "../../uploads/accept";
import { isFileDrag } from "../../uploads/useFileDrop";
import { type Attachment, AttachmentUploads } from "../model/attachments";
import { useRequestsEnv } from "./context";

/** The composer's files: one store per open dialog, read with useSyncExternalStore. */
export function useAttachmentUploads() {
  const [uploads] = useState(() => new AttachmentUploads());
  const items = useSyncExternalStore(uploads.subscribe, uploads.getSnapshot);
  return { uploads, items };
}

/** Drop files anywhere on the composer to attach them. */
export function useAttachDrop(onFiles: (files: File[]) => void) {
  const [over, setOver] = useState(false);
  return {
    over,
    props: {
      onDragOver: (event: DragEvent<HTMLElement>) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        setOver(true);
      },
      onDragLeave: (event: DragEvent<HTMLElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      },
      onDrop: (event: DragEvent<HTMLElement>) => {
        if (!isFileDrag(event)) return;
        event.preventDefault();
        setOver(false);
        const files = Array.from(event.dataTransfer.files);
        if (files.length) onFiles(files);
      },
    },
  };
}

function statusWords(item: Attachment): string {
  switch (item.status) {
    case "queued":
      return "Waiting";
    case "uploading":
      return `Uploading, ${Math.round(item.progress * 100)}%`;
    case "done":
      return "Uploaded";
    case "error":
      return "Not uploaded";
  }
}

/**
 * "Attach files" in the request dialog: pick several at once (or drop them on the dialog), each a
 * row with its size and progress, an X to take it off, and Retry when an upload failed.
 */
export function AttachFiles({
  uploads,
  items,
  leftOut,
  onAdd,
}: {
  uploads: AttachmentUploads;
  items: readonly Attachment[];
  /** Files left out of the last pick because the request was full. */
  leftOut: number;
  onAdd: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const full = items.length >= REQUEST_LIMITS.attachments;
  return (
    <div className="grid gap-2" data-testid="attachments">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <p id={`${id}-label`} className="text-ui font-medium">
          Files
          <span className="font-normal text-text-muted"> (optional)</span>
        </p>
        <Button
          size="sm"
          data-testid="attach-files"
          disabled={full}
          onClick={() => input.current?.click()}
        >
          <Paperclip size={15} aria-hidden /> Attach files
        </Button>
      </div>
      <input
        ref={input}
        data-testid="attach-input"
        type="file"
        multiple
        accept={ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length) onAdd(files);
        }}
      />
      {items.length === 0 ? (
        // The whole dashed box is a button too: pressing it opens the same file chooser as
        // "Attach files", so dropping is never the only way in.
        <button
          type="button"
          data-testid="attach-zone"
          onClick={() => input.current?.click()}
          className="flex items-center gap-2.5 rounded-control border border-dashed border-border-strong px-3 py-2.5 text-left text-ui text-text-muted hover:border-accent hover:bg-surface-muted hover:text-text"
        >
          <Upload size={18} aria-hidden className="shrink-0" />
          <span>
            <span className="font-medium text-text">Choose files from your computer</span>, or drop
            them here. Slides, PDFs, Word files or photos, up to {REQUEST_LIMITS.attachments}.
          </span>
        </button>
      ) : (
        <ul aria-labelledby={`${id}-label`} className="grid gap-2">
          {items.map((item) => (
            <li
              key={item.key}
              data-testid="attachment"
              data-status={item.status}
              className="flex items-start gap-2.5 rounded-control border border-border bg-surface p-3"
            >
              <span className="mt-0.5 shrink-0" aria-hidden>
                {item.status === "done" ? (
                  <CircleCheck size={18} className="text-success" />
                ) : item.status === "error" ? (
                  <CircleAlert size={18} className="text-hue-red-text" />
                ) : (
                  <FileImage size={18} className="text-text-muted" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-ui font-medium [overflow-wrap:anywhere]">{item.name}</p>
                <p className="text-caption text-text-muted">
                  {formatBytes(item.size)} · {statusWords(item)}
                </p>
                {item.status === "uploading" ? (
                  <ProgressBar
                    className="mt-1.5"
                    size="sm"
                    label={`Uploading ${item.name}`}
                    value={Math.round(item.progress * 100)}
                  />
                ) : null}
                {item.status === "error" && item.error ? (
                  <p role="alert" className="mt-1 text-caption text-danger">
                    {item.error.message}
                    {item.error.hint ? ` ${item.error.hint}` : ""}
                  </p>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {item.status === "error" && item.retryable ? (
                  <IconButton
                    size="sm"
                    data-testid="retry-attachment"
                    aria-label={`Retry ${item.name}`}
                    onClick={() => uploads.retry(item.key)}
                  >
                    <RotateCw size={16} />
                  </IconButton>
                ) : null}
                <IconButton
                  size="sm"
                  data-testid="remove-attachment"
                  aria-label={`Remove ${item.name}`}
                  onClick={() => uploads.remove(item.key)}
                >
                  <X size={16} />
                </IconButton>
              </div>
            </li>
          ))}
        </ul>
      )}
      {leftOut > 0 ? (
        <p role="status" className="text-ui text-text-muted">
          A request takes up to {REQUEST_LIMITS.attachments} files, so {leftOut}{" "}
          {leftOut === 1 ? "was" : "were"} left out.
        </p>
      ) : null}
    </div>
  );
}

/** The files on a request card: each opens where files open; one that is gone says so. */
export function AttachmentList({ attachments }: { attachments: readonly RequestAttachment[] }) {
  const { open } = useRequestsEnv();
  if (attachments.length === 0) return null;
  return (
    <div className="mt-2.5" data-testid="request-attachments">
      <p className="mb-1.5 text-caption text-text-muted">
        {attachments.length === 1 ? "1 file attached" : `${attachments.length} files attached`}
      </p>
      <ul className="flex flex-wrap gap-2">
        {attachments.map((a) => (
          <li key={a.fileId} className="min-w-0 max-w-full">
            {a.state === "available" ? (
              <Chip
                hue="accent"
                data-testid="request-attachment"
                data-state={a.state}
                aria-label={`Open ${a.name}`}
                onClick={() => open({ kind: "source", fileId: a.fileId })}
                icon={<Paperclip size={14} aria-hidden />}
              >
                {a.name}
              </Chip>
            ) : (
              <span
                data-testid="request-attachment"
                data-state={a.state}
                className="inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-pill border border-dashed border-border-strong px-3 text-label text-text-muted"
              >
                <Paperclip size={14} aria-hidden className="shrink-0" />
                <span className="truncate line-through">{a.name}</span>
                <span className="shrink-0">
                  {a.state === "trashed" ? "(in the trash)" : "(removed)"}
                </span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
