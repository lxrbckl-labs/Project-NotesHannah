import { REQUEST_LIMITS, type SourceFile, UPLOAD_LIMITS } from "@notes/schema";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError, setUploadTransport, xhrUpload } from "../../../lib/api";
import { AttachmentUploads } from "../model/attachments";
import { RequestCard } from "../RequestCard";
import { RequestComposer } from "../RequestComposer";
import { createMockRequestsStore } from "../store/mock";
import { seedRequests } from "../store/seed";
import { RequestsProvider } from "../ui/context";

/** A controllable upload: the test decides when each one finishes or fails. */
function fakeUploads() {
  const calls: Array<{
    file: File;
    progress: (f: number) => void;
    resolve: (f: SourceFile) => void;
    reject: (e: unknown) => void;
    cancelled: boolean;
  }> = [];
  const upload = (file: File, progress: (f: number) => void) => {
    let resolve!: (f: SourceFile) => void;
    let reject!: (e: unknown) => void;
    const promise = new Promise<SourceFile>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    const call = { file, progress, resolve, reject, cancelled: false };
    calls.push(call);
    return {
      promise,
      cancel: () => {
        call.cancelled = true;
        reject(new ApiClientError(0, { code: "cancelled", message: "Upload canceled." }));
      },
    };
  };
  const discard = vi.fn(async (_id: string) => {});
  return { calls, upload, discard };
}

const fileOf = (name: string, size = 1000) => new File([new Uint8Array(size)], name);
const sourceFile = (id: string, name: string) => ({ id, originalName: name }) as SourceFile;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("AttachmentUploads", () => {
  it("uploads two at a time, keeps her order, and only sends finished files", async () => {
    const f = fakeUploads();
    const uploads = new AttachmentUploads(f);
    uploads.add([fileOf("a.pdf"), fileOf("b.pdf"), fileOf("c.pdf")]);
    expect(f.calls.map((c) => c.file.name)).toEqual(["a.pdf", "b.pdf"]);
    expect(uploads.getSnapshot().map((i) => i.status)).toEqual([
      "uploading",
      "uploading",
      "queued",
    ]);
    expect(uploads.busy).toBe(true);
    f.calls[0]?.progress(0.5);
    expect(uploads.getSnapshot()[0]?.progress).toBe(0.5);
    f.calls[1]?.resolve(sourceFile("fil_b", "b.pdf"));
    await tick();
    expect(f.calls.map((c) => c.file.name)).toEqual(["a.pdf", "b.pdf", "c.pdf"]);
    f.calls[0]?.resolve(sourceFile("fil_a", "a.pdf"));
    f.calls[2]?.resolve(sourceFile("fil_c", "c.pdf"));
    await tick();
    expect(uploads.busy).toBe(false);
    expect(uploads.fileIds).toEqual(["fil_a", "fil_b", "fil_c"]);
  });

  it("removes a file: stops its upload, or trashes what was already uploaded", async () => {
    const f = fakeUploads();
    const uploads = new AttachmentUploads(f);
    uploads.add([fileOf("a.pdf"), fileOf("b.pdf")]);
    f.calls[0]?.resolve(sourceFile("fil_a", "a.pdf"));
    await tick();
    const [a, b] = uploads.getSnapshot();
    uploads.remove(b?.key as number);
    expect(f.calls[1]?.cancelled).toBe(true);
    uploads.remove(a?.key as number);
    expect(f.discard).toHaveBeenCalledWith("fil_a");
    await tick();
    expect(uploads.count).toBe(0);
    expect(uploads.fileIds).toEqual([]);
  });

  it("shows a failure, retries it, and never retries a file that is too large", async () => {
    const f = fakeUploads();
    const uploads = new AttachmentUploads(f);
    uploads.add([fileOf("a.pdf"), fileOf("b.pdf")]);
    // A File's size cannot be faked cheaply in jsdom, so check the too-large path with a stand-in.
    const big = { name: "big.pdf", size: UPLOAD_LIMITS.maxBytes + 1 } as File;
    uploads.add([big]);
    f.calls[0]?.reject(
      new ApiClientError(0, { code: "network", message: "Could not reach the server." }),
    );
    await tick();
    const items = uploads.getSnapshot();
    expect(items[0]).toMatchObject({ status: "error", retryable: true });
    expect(items[0]?.error?.message).toMatch(/connection dropped/);
    expect(items[2]).toMatchObject({ status: "error", retryable: false });
    expect(items[2]?.error?.message).toMatch(/Too large/);
    expect(uploads.failed).toBe(2);
    uploads.retry(items[2]?.key as number);
    expect(uploads.getSnapshot()[2]?.status).toBe("error");
    uploads.retry(items[0]?.key as number);
    expect(uploads.getSnapshot()[0]?.status).toBe("uploading");
  });

  it("takes at most the limit and says how many were left out", () => {
    const f = fakeUploads();
    const uploads = new AttachmentUploads(f);
    const many = Array.from({ length: REQUEST_LIMITS.attachments + 3 }, (_, i) =>
      fileOf(`${i}.pdf`),
    );
    expect(uploads.add(many)).toEqual({ added: REQUEST_LIMITS.attachments, leftOut: 3 });
    expect(uploads.add([fileOf("one more.pdf")])).toEqual({ added: 0, leftOut: 1 });
  });

  it("closing without sending trashes the uploads; after sending they are kept", async () => {
    const f = fakeUploads();
    const uploads = new AttachmentUploads(f);
    uploads.add([fileOf("a.pdf")]);
    f.calls[0]?.resolve(sourceFile("fil_a", "a.pdf"));
    await tick();
    uploads.reset({ discard: false });
    expect(f.discard).not.toHaveBeenCalled();
    uploads.add([fileOf("b.pdf")]);
    f.calls[1]?.resolve(sourceFile("fil_b", "b.pdf"));
    await tick();
    uploads.reset({ discard: true });
    expect(f.discard).toHaveBeenCalledWith("fil_b");
    expect(uploads.count).toBe(0);
  });
});

describe("attaching files in the composer", () => {
  afterEach(() => setUploadTransport(xhrUpload));

  it("attaches several files, blocks sending while they upload, and sends their IDs in order", async () => {
    const user = userEvent.setup();
    const pending: Array<{ name: string; resolve: (f: SourceFile) => void }> = [];
    setUploadTransport((file) => {
      let resolve!: (f: SourceFile) => void;
      const promise = new Promise<SourceFile>((res) => {
        resolve = res;
      });
      pending.push({ name: file.name, resolve });
      return { promise, cancel: () => {} };
    });
    const known = new Map<string, string>();
    const store = createMockRequestsStore({
      empty: true,
      files: (id) =>
        known.has(id)
          ? {
              fileId: id,
              name: known.get(id) as string,
              state: "available",
              type: "pdf",
              bytes: 10,
              pageCount: null,
              status: "converting",
              nodeId: null,
            }
          : undefined,
    });
    const submit = vi.fn(store.create);
    render(
      <RequestComposer open onOpenChange={() => {}} target={{ type: "library" }} submit={submit} />,
    );
    await user.upload(screen.getByTestId("attach-input"), [
      fileOf("Week 9 slides.pdf"),
      fileOf("Handout.pdf"),
    ]);
    const rows = screen.getAllByTestId("attachment");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Week 9 slides.pdf");
    // Files alone are enough to ask, but not while they are still uploading.
    expect(screen.getByRole("button", { name: "Leave request" })).toBeDisabled();
    expect(screen.getByTestId("attachments-wait")).toHaveTextContent("finish uploading");
    for (const [i, p] of pending.entries()) {
      known.set(`fil_${i}`, p.name);
      p.resolve(sourceFile(`fil_${i}`, p.name));
    }
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Leave request" })).toBeEnabled(),
    );
    await user.click(screen.getByRole("button", { name: "Remove Week 9 slides.pdf" }));
    expect(screen.getAllByTestId("attachment")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Leave request" }));
    await waitFor(() =>
      expect(submit).toHaveBeenCalledWith({
        target: { type: "library" },
        kind: "other",
        message: "",
        attachments: ["fil_1"],
      }),
    );
    expect(await screen.findByTestId("composer-done")).toBeInTheDocument();
    expect(store.all()[0]?.attachments.map((a) => a.name)).toEqual(["Handout.pdf"]);
  });
});

describe("files on a request card", () => {
  it("opens an attached file where files open, and marks one that is gone", async () => {
    const user = userEvent.setup();
    const request = seedRequests(Date.now()).find((r) => r.attachments.length > 0);
    if (!request) throw new Error("no seed with files");
    const openSource = vi.fn();
    render(
      <RequestsProvider
        store={createMockRequestsStore({ empty: true })}
        context={{ openSource, openNode: () => {} }}
        navigation={{}}
      >
        <ul>
          <RequestCard
            request={request}
            unread={false}
            actions={{ onEdit: () => {}, onCancel: () => {}, onReopen: () => {} }}
          />
        </ul>
      </RequestsProvider>,
    );
    const list = within(screen.getByTestId("request-attachments"));
    expect(list.getByText("2 files attached")).toBeInTheDocument();
    await user.click(list.getByRole("button", { name: "Open ARBs handout.pdf" }));
    expect(openSource).toHaveBeenCalledWith({ fileId: request.attachments[0]?.fileId });
    expect(list.getByText("(in the trash)")).toBeInTheDocument();
    expect(list.queryByRole("button", { name: /Whiteboard/ })).toBeNull();
  });
});
