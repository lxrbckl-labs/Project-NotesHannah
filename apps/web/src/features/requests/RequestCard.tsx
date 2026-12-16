import { ChevronDown, Pencil, RotateCcw, TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { Badge } from "../../components/ui/badge";
import { Button, buttonClass } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { cn } from "../../lib/cn";
import { formatAgo, formatDateTime } from "../../lib/format";
import {
  actionsFor,
  headline,
  openTarget,
  STATUS_HELP,
  targetName,
  targetTypeLabel,
} from "./model/wording";
import type { StudyRequestWithContext } from "./types";
import { AttachmentList } from "./ui/attachments";
import { useRequestsEnv } from "./ui/context";
import { KindTag, LinkChip, StatusPill, TargetIcon } from "./ui/parts";

export interface CardActions {
  onEdit: (request: StudyRequestWithContext) => void;
  onCancel: (request: StudyRequestWithContext) => void;
  onReopen: (request: StudyRequestWithContext) => void;
}

function When({ iso, prefix }: { iso: string; prefix: string }) {
  return (
    <time dateTime={iso} title={formatDateTime(iso)} className="text-caption text-text-muted">
      {prefix} {formatAgo(iso)}
    </time>
  );
}

export function RequestCard({
  request,
  unread,
  actions,
}: {
  request: StudyRequestWithContext;
  unread: boolean;
  actions: CardActions;
}) {
  const { open } = useRequestsEnv();
  const [showHistory, setShowHistory] = useState(false);
  const can = actionsFor(request.status);
  const target = openTarget(request);
  const name = targetName(request);
  const reply = request.reply;
  const answered = request.status === "done" || request.status === "declined";

  const title = (
    <>
      <span className="mt-0.5 shrink-0 text-text-muted">
        <TargetIcon type={request.target.type} />
      </span>
      <span className="min-w-0 text-left">
        <span className="block truncate text-ui font-semibold">{name}</span>
        <span className="block truncate text-caption text-text-muted">
          {request.context.path ?? targetTypeLabel(request.target.type)}
        </span>
      </span>
    </>
  );

  return (
    <Card
      as="li"
      data-testid="request-card"
      data-status={request.status}
      data-unread={unread ? "true" : undefined}
      className={cn(unread && "border-accent", request.status === "cancelled" && "opacity-80")}
    >
      <div className="flex items-start justify-between gap-3">
        {target ? (
          <button
            type="button"
            data-testid="open-target"
            aria-label={`Open ${name}`}
            onClick={() => open(target)}
            className="-ml-2 -mt-1.5 flex min-h-11 min-w-0 items-start gap-2.5 rounded-control px-2 py-2 hover:bg-surface-muted"
          >
            {title}
          </button>
        ) : (
          <div className="flex min-h-11 min-w-0 items-start gap-2.5 py-0.5">{title}</div>
        )}
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <StatusPill status={request.status} />
          {unread ? (
            <Badge tone="accent" className="font-semibold">
              New answer
            </Badge>
          ) : null}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-start gap-2">
        {request.message.trim() ? <KindTag kind={request.kind} /> : null}
        <p
          data-testid="request-message"
          className="min-w-0 flex-1 basis-56 whitespace-pre-wrap text-body leading-relaxed [overflow-wrap:anywhere]"
        >
          {headline(request)}
        </p>
      </div>
      {request.context.note ? (
        <p className="mt-1.5 text-ui text-text-muted">{request.context.note}</p>
      ) : null}
      {/* The saved instructions she attached, as they read when she left the request. */}
      {request.instructions ? (
        <details
          className="mt-2 rounded-control bg-surface-muted p-3 text-ui"
          data-testid="request-instructions"
        >
          <summary className="cursor-pointer font-medium">
            Instructions: {request.instructions.title}
          </summary>
          <p className="mt-1.5 whitespace-pre-wrap text-text-muted [overflow-wrap:anywhere]">
            {request.instructions.body}
          </p>
        </details>
      ) : null}
      <AttachmentList attachments={request.attachments ?? []} />
      {/* What in her library she pointed at, named as it was when she left the request. */}
      {(request.documents ?? []).length > 0 ? (
        <p className="mt-2 text-ui text-text-muted" data-testid="request-documents">
          <span className="font-medium text-text">Documents: </span>
          {(request.documents ?? []).map((d, i) => (
            <span key={d.nodeId}>
              {i > 0 ? ", " : ""}
              <a
                href={d.kind === "document" ? `/doc/${d.nodeId}` : `/library/${d.nodeId}`}
                className="underline underline-offset-2 hover:text-text"
              >
                {d.title}
              </a>
            </span>
          ))}
        </p>
      ) : null}

      {answered && reply ? (
        <section
          aria-label={request.status === "done" ? "The agent's reply" : "Why it was not done"}
          data-testid="reply"
          className="mt-3 rounded-card bg-surface-muted p-4"
        >
          <p className="mb-1.5 text-caption font-semibold uppercase tracking-wide text-text-muted">
            {request.status === "done" ? "Reply" : "Why not"}
            {reply.by.type === "agent" && reply.by.label ? ` from ${reply.by.label}` : ""}
          </p>
          <p className="whitespace-pre-wrap text-ui leading-relaxed [overflow-wrap:anywhere]">
            {reply.text}
          </p>
          {reply.unsourcedFigures ? (
            <p
              data-testid="unsourced-figures"
              className="mt-2.5 flex items-start gap-2 rounded-control border border-border bg-surface p-3 text-ui text-text-muted"
            >
              <TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0 text-accent" />
              <span>
                Contains figures not found in your notes
                {reply.unsourcedFigureList?.length
                  ? `: ${reply.unsourcedFigureList.join(", ")}`
                  : ""}
                . Worth double-checking.
              </span>
            </p>
          ) : null}
          {reply.links.length > 0 ? (
            <div className="mt-3">
              <p className="mb-1.5 text-caption text-text-muted">Changed or made for you</p>
              <div className="flex flex-wrap gap-2">
                {reply.links.map((link) => (
                  <LinkChip key={JSON.stringify(link)} link={link} />
                ))}
              </div>
            </div>
          ) : null}
        </section>
      ) : request.status === "waiting" || request.status === "in_progress" ? (
        <p className="mt-3 text-ui text-text-muted" data-testid="status-help">
          {STATUS_HELP[request.status]}
        </p>
      ) : null}

      {request.reopens.length > 0 ? (
        <div className="mt-3">
          <button
            type="button"
            aria-expanded={showHistory}
            data-testid="history-toggle"
            onClick={() => setShowHistory((value) => !value)}
            className={buttonClass({ size: "sm" })}
          >
            <ChevronDown
              size={16}
              aria-hidden
              className={cn("transition-transform", showHistory && "rotate-180")}
            />
            History ({request.reopens.length} follow-up{request.reopens.length === 1 ? "" : "s"})
          </button>
          {showHistory ? (
            <ol className="mt-1 grid gap-3 border-l-2 border-border pl-4" data-testid="history">
              {request.reopens.map((reopen) => (
                <li key={reopen.at} className="text-ui">
                  {reopen.previousReply ? (
                    <p className="text-text-muted">
                      <span className="font-medium">Earlier answer: </span>
                      {reopen.previousReply.text}
                    </p>
                  ) : null}
                  <p className="mt-1">
                    <span className="font-medium">You reopened it </span>
                    <When iso={reopen.at} prefix="" />
                    {reopen.note ? <span className="block">“{reopen.note}”</span> : null}
                  </p>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      ) : null}

      {/* The dates sit close under the reply, at the top of this row, not centred against the tall buttons. */}
      <div className="mt-1.5 flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="flex flex-wrap items-center gap-x-2">
          <When iso={request.createdAt} prefix="Left" />
          {reply ? <When iso={reply.at} prefix="Answered" /> : null}
        </div>
        <div className="-mr-2 flex flex-wrap items-center gap-1">
          {can.edit ? (
            <Button variant="ghost" data-testid="edit" onClick={() => actions.onEdit(request)}>
              <Pencil size={15} aria-hidden /> Edit
            </Button>
          ) : null}
          {can.cancel ? (
            <Button
              variant="ghostDanger"
              data-testid="cancel"
              onClick={() => actions.onCancel(request)}
            >
              <X size={15} aria-hidden /> Cancel
            </Button>
          ) : null}
          {can.reopen ? (
            <Button
              variant="ghostAccent"
              data-testid="reopen"
              onClick={() => actions.onReopen(request)}
            >
              <RotateCcw size={15} aria-hidden /> Not right? Reopen
            </Button>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
