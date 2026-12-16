import { MessageCirclePlus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { HeaderArt } from "../../components/art/pills";
import { Button } from "../../components/ui/button";
import { Notice } from "../../components/ui/notice";
import { PageHeader } from "../../components/ui/page-header";
import { EmptyState, ErrorState, LoadingList } from "../../components/ui/states";
import { describeError } from "../../lib/api";
import { cn } from "../../lib/cn";
import { useHotkey } from "../hotkeys";
import { baselineSeen, type Filter, isUnread, markSeen, readSeen } from "./model/wording";
import { RequestCard } from "./RequestCard";
import { RequestComposer } from "./RequestComposer";
import type { RequestsViewProps, StudyRequestWithContext } from "./types";
import { RequestsProvider, useRequestsEnv } from "./ui/context";
import { CancelDialog, EditRequestDialog, ReopenDialog } from "./ui/dialogs";
import { useRequests } from "./ui/hooks";
import { countFor, FILTERS, FilterChip, usePublishRequestsPanel } from "./ui/panel";

/** Her requests, newest first, with filters by status and the actions she may take. */
export function RequestsView({
  store,
  openSource,
  openNode,
  onOpenDocument,
  onOpenQuestion,
  onOpenConcept,
}: RequestsViewProps) {
  return (
    <RequestsProvider
      store={store}
      context={{ openSource, openNode }}
      navigation={{
        ...(onOpenDocument ? { onOpenDocument } : {}),
        ...(onOpenQuestion ? { onOpenQuestion } : {}),
        ...(onOpenConcept ? { onOpenConcept } : {}),
      }}
    >
      <Screen />
    </RequestsProvider>
  );
}

function Screen() {
  const { store } = useRequestsEnv();
  const [notice, setNotice] = useState<{ text: string; bad: boolean } | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const { items, counts, error, refresh } = useRequests(store, filter);
  const [seen, setSeen] = useState(() => readSeen());
  const [composing, setComposing] = useState(false);
  const [editing, setEditing] = useState<StudyRequestWithContext | null>(null);
  const [cancelling, setCancelling] = useState<StudyRequestWithContext | null>(null);
  const [reopening, setReopening] = useState<StudyRequestWithContext | null>(null);
  useHotkey("requests.new", () => setComposing(true));

  // What she has looked at is kept after the list is on screen, so "new" shows once per answer.
  const [unreadNow, setUnreadNow] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!items) return;
    if (
      baselineSeen(
        items.filter((r) => r.status === "done" || r.status === "declined").map((r) => r.id),
      )
    ) {
      setSeen(readSeen());
      window.dispatchEvent(new Event("notes-requests-seen"));
      return;
    }
    const fresh = items.filter((r) => isUnread(r, seen)).map((r) => r.id);
    if (fresh.length === 0) return;
    setUnreadNow((prev) => new Set([...prev, ...fresh]));
    setSeen(markSeen(fresh));
    window.dispatchEvent(new Event("notes-requests-seen"));
  }, [items, seen]);

  useEffect(() => {
    if (!notice || notice.bad) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const actions = useMemo(
    () => ({ onEdit: setEditing, onCancel: setCancelling, onReopen: setReopening }),
    [],
  );

  async function run(work: () => Promise<unknown>, done: string) {
    try {
      await work();
      setNotice({ text: done, bad: false });
      await refresh();
    } catch (caught) {
      const { message, hint } = describeError(caught);
      setNotice({ text: `${message}${hint ? ` ${hint}` : ""}`, bad: true });
      await refresh();
      throw caught;
    }
  }

  // When the shell's right sidebar is showing, it holds New request and the filters; the page then leaves
  // its own out, so they are never in both places.
  const openComposer = useCallback(() => setComposing(true), []);
  const inPanel = usePublishRequestsPanel({ filter, setFilter, counts, onNew: openComposer });

  return (
    <div
      className="mx-auto w-full max-w-6xl px-4 pb-16 pt-4 md:px-8 md:pt-8"
      data-testid="requests"
    >
      {/* On a computer the sidebar entry names the page and the right sidebar holds the button, so there is
          no title block (Alex, 2026-12-15). A phone or tablet keeps it: it carries New request there. */}
      {inPanel ? (
        <h1 className="sr-only">Requests</h1>
      ) : (
        <PageHeader
          art={<HeaderArt kind="requests" />}
          title="Requests"
          description="Notes you leave for an agent: fix this, explain that, make questions."
          className="mb-4"
          actions={
            inPanel ? undefined : (
              <Button
                variant="primary"
                data-testid="new-request"
                hotkey="requests.new"
                onClick={() => setComposing(true)}
              >
                <MessageCirclePlus size={17} aria-hidden /> New request
              </Button>
            )
          }
        />
      )}

      {notice ? (
        <div
          role={notice.bad ? undefined : "status"}
          data-testid="notice"
          className="mt-3 max-w-2xl"
        >
          <Notice tone={notice.bad ? "danger" : "neutral"} icon={notice.bad ? undefined : null}>
            {notice.text}
          </Notice>
        </div>
      ) : null}

      <div className="mt-5">
        {inPanel ? null : (
          <nav
            aria-label="Filter requests by status"
            className="-mx-4 flex gap-2 overflow-x-auto px-4 py-2.5 md:-mx-8 md:px-8"
          >
            {FILTERS.map((f) => (
              <FilterChip
                key={f}
                filter={f}
                count={countFor(counts, f)}
                pressed={filter === f}
                onPick={() => setFilter(f)}
                className="shrink-0"
              />
            ))}
          </nav>
        )}

        <div className={cn("min-w-0", !inPanel && "mt-3")} aria-live="polite">
          {error && !items ? (
            <ErrorState error={error} onRetry={() => void refresh()} />
          ) : !items ? (
            <LoadingList rows={4} label="Loading your requests" />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<MessageCirclePlus size={26} aria-hidden />}
              title={filter === "all" ? "No requests yet" : "Nothing here"}
              action={
                filter === "all" ? (
                  <Button variant="primary" onClick={() => setComposing(true)}>
                    Leave your first request
                  </Button>
                ) : (
                  <Button onClick={() => setFilter("all")}>Show everything</Button>
                )
              }
            >
              {filter === "all"
                ? "When something in your notes is wrong, unclear or missing, leave a request. You can also do it from any page with the Ask button."
                : "No requests are in this state."}
            </EmptyState>
          ) : (
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-3.5" data-testid="request-list">
              {items.map((request) => (
                <RequestCard
                  key={request.id}
                  request={request}
                  unread={unreadNow.has(request.id)}
                  actions={actions}
                />
              ))}
            </ul>
          )}
        </div>
      </div>

      <RequestComposer
        open={composing}
        onOpenChange={setComposing}
        target={{ type: "library" }}
        targetLabel="your whole library"
        submit={async (input) => {
          const created = await store.create(input);
          void refresh();
          return created;
        }}
      />
      <EditRequestDialog
        request={editing}
        onClose={() => setEditing(null)}
        onSave={(id, change) =>
          run(() => store.update(id, change), "Request updated.").then(() => setEditing(null))
        }
      />
      <ReopenDialog
        request={reopening}
        onClose={() => setReopening(null)}
        onReopen={(id, note) =>
          run(() => store.reopen(id, note), "Reopened. It is waiting for an agent again.").then(
            () => setReopening(null),
          )
        }
      />
      <CancelDialog
        request={cancelling}
        onClose={() => setCancelling(null)}
        onCancel={async (id) => {
          setCancelling(null);
          await run(() => store.cancel(id), "Request canceled.").catch(() => undefined);
        }}
      />
    </div>
  );
}
