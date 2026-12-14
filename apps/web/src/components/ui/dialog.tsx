import { X } from "lucide-react";
import { AlertDialog, Dialog } from "radix-ui";
import { createContext, type ReactNode, use, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "../../lib/cn";
import { Button, IconButton } from "./button";

export const overlayClass = "fixed inset-0 z-(--z-overlay) bg-(--color-overlay) anim-fade";
const overlay = overlayClass;

/**
 * The footer of every dialog and sheet: a bar fixed under the scrolling body, with a line above it that
 * runs from one edge of the dialog to the other. Its padding is the same on every side (16px); the bottom
 * is the larger of that and the device's safe area. With nothing in it, it is only the safe area.
 */
export const footerClass =
  // The way out (a button marked `data-cancel`) always sits at the left end, the actions at the right.
  "flex shrink-0 flex-wrap items-center justify-end gap-2 [&>[data-cancel]]:order-first [&>[data-cancel]]:mr-auto border-t border-border p-4 pb-[max(1rem,env(safe-area-inset-bottom))] empty:border-t-0 empty:p-0 empty:pb-[env(safe-area-inset-bottom)]";

const FooterSlot = createContext<HTMLElement | null>(null);

/** The footer bar of a dialog or sheet, and what lets a `DialogFooter` inside the body reach it. */
export function FooterBar({ footer, children }: { footer?: ReactNode; children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return (
    <FooterSlot value={slot}>
      {children}
      <div ref={setSlot} data-dialog-footer className={footerClass}>
        {footer}
      </div>
    </FooterSlot>
  );
}

/**
 * The main actions of a dialog (Save, Cancel and the like), written where their state lives and shown in
 * the dialog's footer, which stays in view however long the body is. A submit button here is outside its
 * form on the page, so give the form an `id` and the button the same `form`. Text that belongs at the
 * left of the bar takes `className="mr-auto"`.
 */
export function DialogFooter({ children }: { children: ReactNode }) {
  const slot = use(FooterSlot);
  return slot ? createPortal(children, slot) : null;
}

function contentClass(sheet: "touch" | "phone", wide = false) {
  const bottom =
    sheet === "touch"
      ? "inset-x-0 bottom-0 max-h-[88dvh] rounded-t-panel xl:inset-auto xl:left-1/2 xl:top-1/2 xl:max-h-[85dvh] xl:w-[30rem] xl:-translate-x-1/2 xl:-translate-y-1/2 xl:rounded-panel"
      : "inset-x-0 bottom-0 max-h-[88dvh] rounded-t-panel md:inset-auto md:left-1/2 md:top-1/2 md:max-h-[85dvh] md:w-[30rem] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-panel";
  return cn(
    "fixed z-(--z-modal) flex flex-col border border-border bg-surface text-text shadow-pop outline-none anim-sheet",
    bottom,
    // A wide dialog (a tree to choose from): the same sheet on touch, a much wider box otherwise.
    wide &&
      (sheet === "touch"
        ? "xl:w-[min(56rem,calc(100vw-32px))]"
        : "md:w-[min(56rem,calc(100vw-32px))]"),
  );
}

/** A dialog that is a bottom sheet on touch layouts ("touch": phone and tablet; "phone": phone only). */
export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  sheet = "phone",
  hideDescription,
  container,
  wide,
  headerExtra,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  sheet?: "touch" | "phone";
  hideDescription?: boolean;
  /** Where to mount; the document body by default. */
  container?: HTMLElement | null;
  /** A much wider box on a computer. */
  wide?: boolean;
  /** A row of tools across the dialog, under the title and description (a search box, a toggle). */
  headerExtra?: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal container={container ?? undefined}>
        <Dialog.Overlay className={overlay} />
        <Dialog.Content
          className={contentClass(sheet, wide)}
          aria-describedby={description ? undefined : undefined}
        >
          <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-0">
            <div className="min-w-0 flex-1 basis-56">
              <Dialog.Title className="font-display text-title font-semibold">{title}</Dialog.Title>
              {description ? (
                <Dialog.Description
                  className={cn("mt-1 text-ui text-text-muted", hideDescription && "sr-only")}
                >
                  {description}
                </Dialog.Description>
              ) : null}
            </div>
            <Dialog.Close asChild>
              <IconButton aria-label="Close" className="-mr-2 -mt-2">
                <X size={20} />
              </IconButton>
            </Dialog.Close>
            {/* A bar of the dialog's own tools, the full width under the title. */}
            {headerExtra ? <div className="w-full min-w-0">{headerExtra}</div> : null}
          </div>
          {/* A line under the header (title, description, and its tools when it has them), so it is
              plain where the header ends and the content begins. */}
          {children ? <div aria-hidden className="mt-4 h-px shrink-0 bg-border" /> : null}
          <FooterBar footer={footer}>
            <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
          </FooterBar>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** A confirmation that names what it affects. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  onConfirm,
  danger,
  busy,
  cancelLabel = "Cancel",
  container,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** What it affects, in a sentence or two. */
  description: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  danger?: boolean;
  busy?: boolean;
  cancelLabel?: string;
  container?: HTMLElement | null;
}) {
  return (
    <AlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <AlertDialog.Portal container={container ?? undefined}>
        <AlertDialog.Overlay className={overlay} />
        <AlertDialog.Content className={contentClass("phone")}>
          <div className="p-5">
            <AlertDialog.Title className="font-display text-title font-semibold">
              {title}
            </AlertDialog.Title>
            <AlertDialog.Description asChild>
              <div className="mt-2 text-ui text-text-muted">{description}</div>
            </AlertDialog.Description>
          </div>
          <div className={footerClass}>
            <AlertDialog.Cancel asChild>
              <Button data-cancel>{cancelLabel}</Button>
            </AlertDialog.Cancel>
            <Button
              variant={danger ? "danger" : "primary"}
              disabled={busy}
              onClick={() => {
                onConfirm();
              }}
            >
              {confirmLabel}
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
