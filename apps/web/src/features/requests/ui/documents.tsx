import { REQUEST_LIMITS } from "@notes/schema";
import { FolderSearch, X } from "lucide-react";
import { Button } from "../../../components/ui/button";
import type { PickedNode } from "../../exams/types";

/**
 * Things already in her library for the agent to work from (optional): chosen in the same tree as an
 * exam's coverage. A folder, lecture or course means everything inside it.
 */
export function DocumentsPicker({
  items,
  onChoose,
  onRemove,
}: {
  items: readonly PickedNode[];
  onChoose: () => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="grid gap-2" data-testid="request-documents">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <p className="text-ui font-medium">
          Documents
          <span className="font-normal text-text-muted"> (optional)</span>
        </p>
        <Button size="sm" data-testid="choose-documents" onClick={onChoose}>
          <FolderSearch size={15} aria-hidden />
          {items.length ? "Change" : "Choose documents"}
        </Button>
      </div>
      {items.length === 0 ? (
        <p className="rounded-card border border-dashed border-border p-3 text-ui text-text-muted">
          Point the agent at notes, lectures or folders you already have, up to{" "}
          {REQUEST_LIMITS.documents}.
        </p>
      ) : (
        <ul className="m-0 grid list-none gap-1.5 p-0">
          {items.map((item) => (
            <li
              key={item.id}
              data-testid="request-document"
              className="flex items-center gap-2 rounded-control bg-surface-muted py-1 pr-1 pl-3 text-ui"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{item.title}</span>
                {item.path ? (
                  <span className="block truncate text-caption text-text-muted">{item.path}</span>
                ) : null}
              </span>
              <button
                type="button"
                aria-label={`Remove ${item.title}`}
                onClick={() => onRemove(item.id)}
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-control text-text-muted hover:bg-surface hover:text-text xl:size-8"
              >
                <X size={16} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
