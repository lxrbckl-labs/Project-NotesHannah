import { useState } from "react";
import { ErrorState, LoadingList } from "../../components/ui/states";
import { useSearch } from "../library/queries";
import { HIT_GROUPS, HitLink, hitKey } from "./hits";
import { OutsideSearch, ResultGroup } from "./rows";
import { SearchField } from "./SearchField";
import { useDebounced } from "./useDebounced";
import { useResultKeys } from "./useResultKeys";

export { hitHref } from "./hits";

/** A search field and its results: the node-name search used by the Search tab and quick-find. */
export function SearchPanel({
  onPick,
  autoFocus,
  initialQuery = "",
  onQueryChange,
}: {
  onPick?: () => void;
  autoFocus?: boolean;
  initialQuery?: string;
  onQueryChange?: (q: string) => void;
}) {
  const [q, setQ] = useState(initialQuery);
  const debounced = useDebounced(q.trim());
  const query = useSearch(debounced);
  const keys = useResultKeys();

  return (
    <div>
      <SearchField
        ref={keys.field}
        label="Search your library"
        autoFocus={autoFocus}
        placeholder="Search courses, lectures, folders"
        value={q}
        onValueChange={(value) => {
          setQ(value);
          onQueryChange?.(value);
        }}
        onKeyDown={keys.onFieldKeyDown}
      />

      <div className="mt-4" aria-live="polite">
        {debounced === "" ? (
          <p className="px-1 text-ui text-text-muted">
            Type to search the names of everything in your library.
          </p>
        ) : query.isPending ? (
          <LoadingList rows={3} label="Searching" />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => query.refetch()} />
        ) : query.data.length === 0 ? (
          // biome-ignore lint/a11y/noStaticElementInteractions: arrow keys move between the result links
          <div ref={keys.list} onKeyDown={keys.onListKeyDown}>
            <p className="px-1 text-ui text-text-muted">Nothing matches “{debounced}”.</p>
            <OutsideSearch q={debounced} onPick={onPick} />
          </div>
        ) : (
          // biome-ignore lint/a11y/noStaticElementInteractions: arrow keys move between the result links
          <div ref={keys.list} onKeyDown={keys.onListKeyDown} className="grid gap-4">
            {HIT_GROUPS.map(({ kind, title }) => {
              const hits = query.data.filter((h) => h.kind === kind);
              if (hits.length === 0) return null;
              return (
                <ResultGroup key={kind} title={title} testId={`results-${kind}`}>
                  {hits.map((hit) => (
                    <li key={hitKey(hit)}>
                      <HitLink hit={hit} q={debounced} onPick={onPick} />
                    </li>
                  ))}
                </ResultGroup>
              );
            })}
            <OutsideSearch q={debounced} onPick={onPick} />
          </div>
        )}
      </div>
    </div>
  );
}
