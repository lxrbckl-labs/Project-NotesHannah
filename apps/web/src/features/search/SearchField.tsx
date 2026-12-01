import { Search } from "lucide-react";
import type { InputHTMLAttributes, Ref } from "react";
import { inputClass } from "../../components/ui/field";
import { cn } from "../../lib/cn";

/** The search field every search in the app uses: the magnifier, the field, the search key on a phone. */
export function SearchField({
  value,
  onValueChange,
  label,
  ref,
  className,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type" | "className"> & {
  value: string;
  onValueChange: (value: string) => void;
  /** Its accessible name; leave out when a visible label names it through `id`. */
  label?: string;
  ref?: Ref<HTMLInputElement>;
  /** For the wrapper (width, margins). */
  className?: string;
}) {
  return (
    <div className={cn("relative", className)}>
      <Search
        size={18}
        aria-hidden
        className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted"
      />
      <input
        ref={ref}
        type="search"
        aria-label={label}
        enterKeyHint="search"
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        className={cn(inputClass, "pl-10")}
        {...rest}
      />
    </div>
  );
}
