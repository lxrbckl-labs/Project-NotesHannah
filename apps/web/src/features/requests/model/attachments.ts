import { REQUEST_LIMITS, type SourceFile, UPLOAD_LIMITS } from "@notes/schema";
import { ApiClientError, appHttp, startUpload, type UploadHandle } from "../../../lib/api";
import { uploadFailure } from "../../../lib/messages";

export type AttachmentStatus = "queued" | "uploading" | "done" | "error";

/** One file she picked for a request, from the moment she picks it until the request is sent. */
export interface Attachment {
  key: number;
  file: File;
  name: string;
  size: number;
  status: AttachmentStatus;
  /** 0 to 1 while uploading. */
  progress: number;
  /** The uploaded file, once done: its ID goes with the request. */
  result?: SourceFile;
  error?: { message: string; hint?: string };
  /** False when trying again cannot help (too large, a type the app cannot read). */
  retryable: boolean;
}

export interface AttachmentDeps {
  /** The app's one upload path (POST /api/uploads); the mock swaps the transport underneath. */
  upload: (file: File, onProgress: (fraction: number) => void) => UploadHandle;
  /** Put an uploaded file she took off the request in the trash (restorable, like any file). */
  discard: (fileId: string) => Promise<unknown>;
}

const defaults: AttachmentDeps = {
  // Uploaded to the inbox; the server files them where the request is about when it is sent.
  upload: (file, onProgress) => startUpload(file, null, onProgress),
  discard: (fileId) => appHttp.post(`/files/${fileId}/trash`),
};

/** Two at a time, like the upload tray, so twenty photos do not choke a phone's connection. */
const CONCURRENCY = 2;

const NOT_RETRYABLE = new Set(["too_large", "unsupported_type"]);

/**
 * The files attached to one request while she writes it. Each uploads through the normal upload
 * route as soon as she picks it, with progress; she can remove one (an upload is stopped, a finished
 * one goes to the trash) or retry a failed one. A plain store, so React reads it with
 * useSyncExternalStore and tests drive it without a screen.
 */
export class AttachmentUploads {
  private items: Attachment[] = [];
  private snapshot: readonly Attachment[] = [];
  private listeners = new Set<() => void>();
  private handles = new Map<number, UploadHandle>();
  private next = 1;
  private deps: AttachmentDeps;

  constructor(deps: Partial<AttachmentDeps> = {}) {
    this.deps = { ...defaults, ...deps };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getSnapshot = () => this.snapshot;

  private emit() {
    this.snapshot = [...this.items];
    for (const listener of this.listeners) listener();
  }

  private patch(key: number, change: Partial<Attachment>) {
    this.items = this.items.map((item) => (item.key === key ? { ...item, ...change } : item));
    this.emit();
  }

  /** Add files; returns how many were left out because the request is full. */
  add(files: readonly File[]): { added: number; leftOut: number } {
    const room = Math.max(0, REQUEST_LIMITS.attachments - this.items.length);
    const taken = files.slice(0, room);
    for (const file of taken) {
      const tooBig = file.size > UPLOAD_LIMITS.maxBytes;
      this.items.push({
        key: this.next++,
        file,
        name: file.name,
        size: file.size,
        status: tooBig ? "error" : "queued",
        progress: 0,
        retryable: !tooBig,
        ...(tooBig
          ? {
              error: uploadFailure(
                new ApiClientError(413, { code: "too_large", message: "Too large" }),
              ),
            }
          : {}),
      });
    }
    this.emit();
    this.pump();
    return { added: taken.length, leftOut: files.length - taken.length };
  }

  private pump() {
    const running = this.items.filter((i) => i.status === "uploading").length;
    const waiting = this.items.filter((i) => i.status === "queued");
    for (const item of waiting.slice(0, Math.max(0, CONCURRENCY - running))) this.start(item);
  }

  private start(item: Attachment) {
    this.patch(item.key, { status: "uploading", progress: 0, error: undefined });
    const handle = this.deps.upload(item.file, (fraction) => {
      if (this.has(item.key)) this.patch(item.key, { progress: fraction });
    });
    this.handles.set(item.key, handle);
    handle.promise
      .then((result) => {
        // Removed while it was finishing: it is not wanted, so it goes to the trash too.
        if (!this.has(item.key)) return void this.discard(result.id);
        this.patch(item.key, { status: "done", progress: 1, result });
      })
      .catch((error: unknown) => {
        if (!this.has(item.key)) return;
        const code = error instanceof ApiClientError ? error.code : "";
        this.patch(item.key, {
          status: "error",
          error: uploadFailure(error),
          retryable: !NOT_RETRYABLE.has(code),
        });
      })
      .finally(() => {
        this.handles.delete(item.key);
        this.pump();
      });
  }

  private has(key: number): boolean {
    return this.items.some((i) => i.key === key);
  }

  private discard(fileId: string) {
    this.deps.discard(fileId).catch(() => {
      // Best effort: if it cannot be trashed it simply stays in her inbox.
    });
  }

  /** Take a file off the request: stop its upload, or trash what was already uploaded. */
  remove(key: number) {
    const item = this.items.find((i) => i.key === key);
    if (!item) return;
    this.items = this.items.filter((i) => i.key !== key);
    if (item.status === "uploading") this.handles.get(key)?.cancel();
    if (item.status === "done" && item.result) this.discard(item.result.id);
    this.emit();
    this.pump();
  }

  retry(key: number) {
    const item = this.items.find((i) => i.key === key);
    if (item?.status !== "error" || !item.retryable) return;
    this.patch(key, { status: "queued", progress: 0, error: undefined });
    this.pump();
  }

  /**
   * Forget every file. `discard` (she closed the dialog without sending) stops the uploads and trashes
   * what was uploaded; after sending, the files belong to the request and are kept.
   */
  reset({ discard }: { discard: boolean }) {
    const items = this.items;
    this.items = [];
    for (const item of items) {
      if (!discard) continue;
      if (item.status === "uploading") this.handles.get(item.key)?.cancel();
      if (item.status === "done" && item.result) this.discard(item.result.id);
    }
    this.emit();
  }

  /** The IDs to send, in the order she added them. */
  get fileIds(): string[] {
    return this.items.flatMap((i) => (i.status === "done" && i.result ? [i.result.id] : []));
  }

  /** Still uploading (or waiting to): the request cannot be sent yet. */
  get busy(): boolean {
    return this.items.some((i) => i.status === "uploading" || i.status === "queued");
  }

  /** Failed and not yet removed or retried: the request cannot be sent yet. */
  get failed(): number {
    return this.items.filter((i) => i.status === "error").length;
  }

  get count(): number {
    return this.items.length;
  }
}
