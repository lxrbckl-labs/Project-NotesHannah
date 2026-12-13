import {
  REQUEST_LIMITS,
  type RequestKind,
  type RequestTarget,
  type StudyRequest,
} from "@notes/schema";
import { CircleCheck, Info } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "../../components/ui/button";
import { Notice } from "../../components/ui/notice";
import { Sheet } from "../../components/ui/sheet";
import { describeError } from "../../lib/api";
import { cn } from "../../lib/cn";
import { REQUEST_STATUS_HUE } from "../../lib/roles";
import type { PickedNode } from "../exams/types";
import { useOptionalPickNodes } from "../library/pickNodes";
import { HONEST_NOTE, TARGET_NOUN } from "./model/wording";
import type { SubmitRequest } from "./types";
import { AttachFiles, useAttachDrop, useAttachmentUploads } from "./ui/attachments";
import { DocumentsPicker } from "./ui/documents";
import { Examples, KindPicker, MessageBox } from "./ui/form";
import { InstructionPicker, useSavedInstructions } from "./ui/instructions";
import { TargetIcon } from "./ui/parts";

export interface RequestComposerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What the request is about; chosen by the screen that opens the composer. */
  target: RequestTarget;
  /** The target's name for display ("Beta blockers", "Question 14"). */
  targetLabel?: string;
  /** A quick action to start with. */
  defaultKind?: RequestKind;
  /** Words to start with, e.g. a list of drugs. */
  defaultMessage?: string;
  /** Leaves the request: the requests store's `create`, or any function with its shape. */
  submit: SubmitRequest;
  onCreated?: (request: StudyRequest) => void;
  /** When given, the confirmation offers a way to her list of requests. */
  onOpenRequests?: () => void;
}

/**
 * A sheet (phone) or dialog (tablet and computer) for asking an agent to do something about one
 * thing. Any screen can open it with a target; quick actions and ideas teach what is possible.
 */
export function RequestComposer({
  open,
  onOpenChange,
  target,
  targetLabel,
  defaultKind,
  defaultMessage,
  submit,
  onCreated,
  onOpenRequests,
}: RequestComposerProps) {
  const [kind, setKind] = useState<RequestKind | null>(defaultKind ?? null);
  const [message, setMessage] = useState(defaultMessage ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [created, setCreated] = useState<StudyRequest | null>(null);
  // Her saved instructions (Settings), and the one chosen for this request.
  const saved = useSavedInstructions();
  const [instructionId, setInstructionId] = useState<string | null>(null);
  const instruction = saved.list.find((i) => i.id === instructionId) ?? null;
  // Files she attaches: each uploads as soon as she picks it; their IDs go with the request.
  const { uploads, items: files } = useAttachmentUploads();
  const [leftOut, setLeftOut] = useState(0);
  const addFiles = (picked: File[]) => setLeftOut(uploads.add(picked).leftOut);
  const drop = useAttachDrop(addFiles);
  // Things already in her library to work from (optional), chosen in the library's own picker.
  const pickNodes = useOptionalPickNodes();
  const [documents, setDocuments] = useState<PickedNode[]>([]);
  const chooseDocuments = async () => {
    if (!pickNodes) return;
    const picked = await pickNodes({
      selected: documents.map((d) => d.id),
      title: "Which documents should the agent use?",
      pick: "places",
      allowNone: true,
    });
    if (picked) setDocuments(picked.slice(0, REQUEST_LIMITS.documents));
  };

  // Each time the dialog opens it starts fresh from what the caller preset.
  useEffect(() => {
    if (!open) return;
    setKind(defaultKind ?? null);
    setMessage(defaultMessage ?? "");
    setBusy(false);
    setError(null);
    setCreated(null);
    setInstructionId(null);
    setLeftOut(0);
    setDocuments([]);
  }, [open, defaultKind, defaultMessage]);

  // Closing without sending: the files she uploaded for it go to the trash (restorable).
  const close = (next: boolean) => {
    if (!next && !created) uploads.reset({ discard: true });
    onOpenChange(next);
  };

  const trimmed = message.trim();
  const fileIds = files.flatMap((f) => (f.status === "done" && f.result ? [f.result.id] : []));
  const uploading = files.some((f) => f.status === "uploading" || f.status === "queued");
  const failedFiles = files.filter((f) => f.status === "error").length;
  // Instructions or attached files say what she wants on their own, so they are enough to send.
  const asked = kind !== null || trimmed.length > 0 || instruction !== null || fileIds.length > 0;
  const canSend = asked && !uploading && failedFiles === 0;
  const name = targetLabel ?? TARGET_NOUN[target.type];

  async function send() {
    if (!canSend || busy) return;
    setBusy(true);
    setError(null);
    try {
      const request = await submit({
        target,
        kind: kind ?? "other",
        message: trimmed,
        // A copy of the instruction as it reads now travels with the request.
        ...(instruction
          ? { instructions: { title: instruction.title, body: instruction.body } }
          : {}),
        ...(fileIds.length > 0 ? { attachments: fileIds } : {}),
        ...(documents.length > 0 ? { documents: documents.map((d) => d.id) } : {}),
      });
      // The files now belong to the request.
      uploads.reset({ discard: false });
      setCreated(request);
      onCreated?.(request);
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
    }
  }

  const failure = error ? describeError(error) : null;

  return (
    <Sheet
      open={open}
      onOpenChange={close}
      placement="center"
      // Wide and short on a computer: what is asked on the left, what goes with it on the right.
      wide={!created}
      title={created ? "Request left" : "Ask an agent"}
      description={created ? undefined : `Tell an agent what you would like done about ${name}.`}
      footer={
        created ? (
          <>
            {onOpenRequests ? (
              <Button
                onClick={() => {
                  close(false);
                  onOpenRequests();
                }}
              >
                See my requests
              </Button>
            ) : null}
            <Button variant="primary" onClick={() => close(false)}>
              Done
            </Button>
          </>
        ) : (
          <>
            <Button data-cancel onClick={() => close(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              data-testid="send-request"
              disabled={!canSend || busy}
              onClick={() => void send()}
            >
              {busy ? "Leaving it…" : "Leave request"}
            </Button>
          </>
        )
      }
    >
      {created ? (
        <div className="flex flex-col items-center py-4 text-center" data-testid="composer-done">
          <div
            data-hue={REQUEST_STATUS_HUE.done}
            className="mb-4 flex size-14 items-center justify-center rounded-card bg-tone-soft text-tone-text"
          >
            <CircleCheck size={26} aria-hidden />
          </div>
          <p className="text-body font-medium">It is waiting for an agent.</p>
          <p className="mt-1.5 max-w-sm text-ui text-text-muted">{HONEST_NOTE}</p>
        </div>
      ) : (
        <form
          className={cn(
            "relative grid gap-5 rounded-card md:grid-cols-2 md:gap-x-6",
            drop.over && "outline-2 outline-offset-4 outline-accent outline-dashed",
          )}
          data-testid="composer-form"
          data-drop={drop.over ? "over" : undefined}
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
          {...drop.props}
        >
          {drop.over ? (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-card bg-surface/90 text-body font-medium"
            >
              Drop to attach
            </div>
          ) : null}
          <div className="grid min-w-0 content-start gap-5">
            <div
              className="flex items-center gap-2.5 rounded-card bg-surface-muted p-3 text-ui"
              data-testid="composer-target"
            >
              <span className="text-text-muted">
                <TargetIcon type={target.type} />
              </span>
              <span className="min-w-0">
                <span className="text-text-muted">About </span>
                <span className="font-medium [overflow-wrap:anywhere]">{name}</span>
              </span>
            </div>
            <KindPicker targetType={target.type} value={kind} onChange={setKind} />
            <MessageBox
              label={kind ? "Anything to add?" : "What would you like?"}
              value={message}
              onChange={setMessage}
              required={kind === null && instruction === null && files.length === 0}
              placeholder={
                kind
                  ? "Optional: say more about what you want."
                  : "Write it the way you would say it."
              }
              autoFocus={!defaultMessage}
            />
          </div>
          <div className="grid min-w-0 content-start gap-5">
            <InstructionPicker
              list={saved.list}
              value={instructionId}
              onChange={setInstructionId}
              onManage={
                saved.onManage
                  ? () => {
                      close(false);
                      saved.onManage?.();
                    }
                  : undefined
              }
            />
            {pickNodes ? (
              <DocumentsPicker
                items={documents}
                onChoose={() => void chooseDocuments()}
                onRemove={(id) => setDocuments(documents.filter((d) => d.id !== id))}
              />
            ) : null}
            <AttachFiles uploads={uploads} items={files} leftOut={leftOut} onAdd={addFiles} />
            {uploading || failedFiles > 0 ? (
              <p role="status" className="text-ui text-text-muted" data-testid="attachments-wait">
                {uploading
                  ? "The request can be left once the files finish uploading."
                  : "Retry or remove the files that did not upload, then leave the request."}
              </p>
            ) : null}
            <Examples
              targetType={target.type}
              onPick={(text) => {
                setKind(null);
                setMessage(text);
              }}
            />
          </div>
          <div className="md:col-span-2">
            <Notice tone="accent" icon={<Info size={18} />}>
              {HONEST_NOTE}
            </Notice>
          </div>
          {failure ? (
            <p role="alert" className="text-ui text-danger md:col-span-2">
              {failure.message}
              {failure.hint ? ` ${failure.hint}` : ""}
            </p>
          ) : null}
        </form>
      )}
    </Sheet>
  );
}
