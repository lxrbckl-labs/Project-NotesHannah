/**
 * The bar joined to the top edge of a table or a comparison while it is being edited (rows, columns,
 * headings): one look for both blocks. The box under it drops its top corners (TABLE_UNDER_BAR).
 */
export const TABLE_BAR =
  "flex flex-wrap items-center gap-0.5 rounded-t-card border border-b-0 border-border-strong bg-surface-muted p-1";
/** A control in the bar: the size of the app's other bars (32px on a computer, 44px to touch). */
export const TABLE_BAR_ITEM =
  "inline-flex min-h-11 items-center gap-1.5 rounded-control px-2.5 text-label font-medium text-text-muted hover:bg-surface hover:text-text xl:min-h-8";
export const TABLE_BAR_ON = "bg-accent-soft text-accent hover:bg-accent-soft hover:text-accent";
export const TABLE_BAR_LINE = "-my-1 mx-0.5 w-px self-stretch bg-border-strong";
export const TABLE_UNDER_BAR = "rounded-t-none";
