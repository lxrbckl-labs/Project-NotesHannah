import { Star } from "lucide-react";
import { IconButton } from "../../../components/ui/button";
import { SegmentedControl } from "../../../components/ui/segmented";
import type { StarFilter } from "../lib/favourites";

/**
 * The library's star button (NodeHeader): pressed when it is a favorite. The name says which item,
 * because a list has one star per row; the tooltip shows the same words.
 */
export function FavoriteStar({
  name,
  on,
  onToggle,
}: {
  /** The item's title, e.g. "Lecture 7: Beta-blockers". */
  name: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <IconButton
      aria-label={on ? `Remove ${name} from favorites` : `Add ${name} to favorites`}
      pressed={on}
      data-testid="favorite-star"
      onClick={onToggle}
    >
      <Star size={20} className={on ? "fill-current" : undefined} />
    </IconButton>
  );
}

/** All or only the starred ones. */
export function FavoritesFilter({
  value,
  onChange,
  className,
}: {
  value: StarFilter;
  onChange: (value: StarFilter) => void;
  /** For a filter that sits inside another bar: drops its own track. */
  className?: string;
}) {
  return (
    <SegmentedControl
      label="Show"
      value={value}
      onValueChange={onChange}
      {...(className ? { className } : {})}
      items={[
        { value: "all", label: "All" },
        // The star alone; "Favorites" stays as its name for a screen reader.
        { value: "favorites", label: "Favorites", icon: <Star />, iconOnly: true },
      ]}
    />
  );
}

/** With Favorites chosen and nothing starred: the library's empty line, pointing at the star. */
export function NoFavorites({ children }: { children: string }) {
  return (
    <p
      data-testid="no-favorites"
      className="flex items-center gap-3 rounded-card border border-dashed border-border-strong bg-surface/55 px-4 py-4 text-ui text-text-muted backdrop-blur-md"
    >
      <Star size={18} aria-hidden className="shrink-0" />
      {children}
    </p>
  );
}
