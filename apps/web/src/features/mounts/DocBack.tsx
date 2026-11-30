import { ArrowLeft } from "lucide-react";
import { backButtonClass } from "../../components/ui/button";
import { Tooltip } from "../../components/ui/tooltip";
import { useBack } from "../../lib/useBack";

/**
 * The Back arrow of a document's page and canvas: back to where she came from in this tab (a search, the
 * lecture, a source), and with nowhere to go back to, to `fallback` (the place the lecture is filed).
 */
export function DocBack({ fallback, label = "Back" }: { fallback: string; label?: string }) {
  const back = useBack(fallback);
  return (
    <Tooltip content={label}>
      <button type="button" aria-label={label} onClick={back} className={backButtonClass}>
        <ArrowLeft size={20} />
      </button>
    </Tooltip>
  );
}
