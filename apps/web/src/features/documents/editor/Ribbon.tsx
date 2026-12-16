import { type Block, COLOR_TOKENS, type ColorToken } from "@notes/schema";
import {
  ChevronRight,
  CircleHelp,
  Highlighter,
  Link2,
  MoreHorizontal,
  Palette,
  Plus,
  Redo2,
  Type,
  Undo2,
} from "lucide-react";
import { DropdownMenu } from "radix-ui";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { menuContentClass, menuItemClass, menuSeparatorClass } from "../../../components/ui/menu";
import { Tooltip } from "../../../components/ui/tooltip";
import { cn } from "../../../lib/cn";
import { HUE_LABEL } from "../../../lib/hues";
import { useActions } from "../context";
import { BlockStyleMenu, blockStyleOf, StyleItems } from "./BlockStyleMenu";
import {
  ActionButtons,
  anchorBlockId,
  type ToolAction,
  useIndentActions,
  useListActions,
  useQuickInserts,
} from "./BlockTools";
import { type CaretTarget, colourBlock, useCaretTarget } from "./caret";
import { ShortcutHelp } from "./ShortcutHelp";
import {
  BlockColourPicker,
  chainOf,
  Divider,
  HighlightPicker,
  InBarContext,
  keepCaret,
  LinkPicker,
  MarkButtons,
  type MarkId,
  MOD,
  markActions,
  SHIFT,
  ToolButton,
  useMarks,
  useToolSquareClass,
} from "./tools";

/** Blocks whose colour the schema keeps (see the block menu's "Colour"). */
const COLOURABLE = new Set([
  "paragraph",
  "heading",
  "callout",
  "quote",
  "drug_card",
  "comparison_table",
  "mnemonic",
]);

/**
 * How the document bar makes room, one step at a time, as the window narrows: each step is the
 * number of the fold from which it holds. The formatting tools go into "More" from the least used;
 * the document's own controls shorten their words; bold, italic, underline, the style and undo
 * stay longest.
 */
export const FOLD = {
  shortcuts: 1,
  /** The document's full-screen button (the View menu and F still have it). */
  fullScreen: 1,
  inserts: 2,
  indent: 3,
  lists: 4,
  colours: 5,
  rareMarks: 6,
  insertWords: 7,
  insert: 8,
  styleName: 9,
  undo: 10,
  style: 11,
  marks: 12,
} as const;
const MAX_FOLD = 12;

/** Below this width the bar's Read and Edit lose their words, in both modes alike (it never moves). */
const WORDLESS_MODES = 640;

/**
 * The fold the document bar needs: from none, one step per pass before paint, until nothing in the
 * bar runs past its edge. It starts over when the bar's width changes or `key` does (the mode, full
 * screen, what the bar holds). `wordlessModes` depends on the width alone, so Read and Edit look
 * the same, in the same place, whichever is on.
 */
export function useBarFold(
  row: RefObject<HTMLElement | null>,
  key: string,
): { fold: number; wordlessModes: boolean } {
  const [width, setWidth] = useState(0);
  const [fold, setFold] = useState(0);
  useEffect(() => {
    const el = row.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.round(entry?.contentRect.width ?? 0);
      setWidth((w) => (w === next ? w : next));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [row]);
  const fitted = useRef("");
  useLayoutEffect(() => {
    const el = row.current;
    if (!el || width === 0) return;
    const now = `${width} ${key}`;
    if (fitted.current !== now) {
      // More or less room, or other things in the bar: unfold everything and fit again.
      fitted.current = now;
      if (fold !== 0) {
        setFold(0);
        return;
      }
    }
    if (fold < MAX_FOLD && overflows(el)) setFold(fold + 1);
  }, [fold, width, key, row]);
  return { fold, wordlessModes: width > 0 && width < WORDLESS_MODES };
}

/** Something in the bar runs past its box: the bar itself, or a group that shrinks (`data-fit`). */
function overflows(row: HTMLElement): boolean {
  if (row.scrollWidth > row.clientWidth + 1) return true;
  for (const el of row.querySelectorAll<HTMLElement>("[data-fit]"))
    if (el.scrollWidth > el.clientWidth + 1) return true;
  return false;
}

/**
 * The formatting tools, Word and AFFiNE style, inside the document's bar while editing on a tablet
 * or a computer: one surface with the document's own controls. They reflect the block and the marks
 * where the caret is, and act on that editor even when a menu has the focus for a moment. With no
 * text being edited they rest, grayed out, so the bar still reads as "this page can be formatted".
 * What does not fit goes into "More" (`fold`, from `useBarFold`).
 */
export function Ribbon({
  blocks,
  canUndo,
  canRedo,
  touch,
  fold,
  away = [],
}: {
  blocks: readonly Block[];
  canUndo: boolean;
  canRedo: boolean;
  touch: boolean;
  fold: number;
  /** The document's own controls that made way for the tools: the last group in "More". */
  away?: ToolAction[];
}) {
  const actions = useActions();
  const target = useCaretTarget(blocks);
  const { editor, block } = target;
  const marks = useMarks(editor);
  const lists = useListActions(target);
  const indents = useIndentActions(target);
  const quick = useQuickInserts(target);
  const tips = !touch;
  const at = (step: number) => fold >= step;

  const colourable = Boolean(block && COLOURABLE.has(block.type));
  const colour = block?.style?.color ?? null;
  const pickColour = (token: ColorToken | null) => {
    if (block) colourBlock(actions, block, token, editor);
  };

  const openInsert = (anchor: DOMRect) => {
    const empty = block?.type === "paragraph" && block.content.text.length === 0;
    actions.openInsertMenu(anchorBlockId(actions, block), empty, anchor, "", "plus");
  };

  // Folded popovers (the link field, the cheat sheet) open beside "More" once its menu has closed.
  const more = useRef<HTMLButtonElement>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);

  const shown: MarkId[] = [];
  if (!at(FOLD.marks)) shown.push("bold", "italic", "underline");
  if (!at(FOLD.rareMarks)) shown.push("strike", "code");
  const allMarks = markActions(editor, marks);
  const foldedMarks = allMarks.filter((m) => !shown.includes(m.id));

  const folded: ToolAction[][] = [];
  if (at(FOLD.undo))
    folded.push([
      {
        id: "undo",
        label: "Undo",
        icon: <Undo2 />,
        shortcut: `${MOD}Z`,
        disabled: !canUndo,
        run: () => actions.controller.undo(),
      },
      {
        id: "redo",
        label: "Redo",
        icon: <Redo2 />,
        shortcut: `${SHIFT}${MOD}Z`,
        disabled: !canRedo,
        run: () => actions.controller.redo(),
      },
    ]);
  if (foldedMarks.length > 0) folded.push(foldedMarks);
  if (at(FOLD.lists)) folded.push(lists);
  if (at(FOLD.indent)) folded.push(indents);
  if (at(FOLD.inserts)) folded.push(quick);
  if (away.length > 0) folded.push(away);

  // The groups left to right, a thin line between each two.
  const groups: ReactNode[] = [];
  if (!at(FOLD.undo))
    groups.push(
      <ToolButton
        key="undo"
        label="Undo"
        shortcut={`${MOD}Z`}
        disabled={!canUndo}
        tooltips={tips}
        onPress={() => actions.controller.undo()}
      >
        <Undo2 />
      </ToolButton>,
      <ToolButton
        key="redo"
        label="Redo"
        shortcut={`${SHIFT}${MOD}Z`}
        disabled={!canRedo}
        tooltips={tips}
        onPress={() => actions.controller.redo()}
      >
        <Redo2 />
      </ToolButton>,
    );
  // No lines between the formatting groups: they are all ways to shape the text, and read as one run.
  if (!at(FOLD.style)) {
    groups.push(<BlockStyleMenu key="style" target={target} narrow={at(FOLD.styleName)} />);
  }
  if (shown.length > 0) {
    groups.push(
      <MarkButtons key="marks" editor={editor} marks={marks} tooltips={tips} only={shown} />,
    );
  }
  if (!at(FOLD.colours)) {
    groups.push(
      <HighlightPicker key="highlight" editor={editor} current={marks.highlight} tooltips={tips} />,
      <BlockColourPicker
        key="colour"
        current={colour}
        onPick={pickColour}
        disabled={!editor || !colourable}
        tooltips={tips}
      />,
      <LinkPicker key="link" editor={editor} current={marks.link} tooltips={tips} />,
    );
  }
  if (!at(FOLD.lists) || !at(FOLD.indent)) {
    if (!at(FOLD.lists)) groups.push(<ActionButtons key="lists" items={lists} tooltips={tips} />);
    groups.push(<ActionButtons key="indent" items={indents} tooltips={tips} />);
  }
  if (!at(FOLD.insert))
    groups.push(
      <InsertButton
        key="insert"
        onOpen={openInsert}
        tooltips={tips}
        words={!at(FOLD.insertWords)}
      />,
    );
  if (!at(FOLD.inserts)) groups.push(<ActionButtons key="inserts" items={quick} tooltips={tips} />);
  if (fold > 0)
    groups.push(
      <MoreMenu
        key="more"
        buttonRef={more}
        style={at(FOLD.style) ? target : null}
        insert={at(FOLD.insert)}
        groups={folded}
        colours={
          at(FOLD.colours)
            ? {
                disabled: !editor,
                highlight: marks.highlight,
                onHighlight: (token) => {
                  if (!editor || editor.isDestroyed) return;
                  if (token) chainOf(editor).setMark("highlight", { color: token }).run();
                  else chainOf(editor).unsetMark("highlight").run();
                },
                block: colour,
                blockDisabled: !editor || !colourable,
                onBlock: pickColour,
                link: Boolean(marks.link),
              }
            : null
        }
        shortcuts={at(FOLD.shortcuts)}
        onClosed={(next) => {
          if (next === "link") {
            // The address field takes the focus itself and gives it back to the text.
            setLinkOpen(true);
            return;
          }
          if (next === "insert") {
            // The insert menu has its own search field.
            const rect = more.current?.getBoundingClientRect();
            if (rect) openInsert(rect);
            return;
          }
          if (editor && !editor.isDestroyed && !editor.isFocused) editor.commands.focus();
          if (next === "shortcuts") setKeysOpen(true);
        }}
      />,
    );
  if (!at(FOLD.shortcuts)) {
    // Help sits first, straight after the left sidebar's button and before undo (Alex, 2026-12-15),
    // with a line after it. The line at the far end still parts the formatting tools from the bar's
    // view buttons and history.
    if (groups.length > 0) groups.push(<Divider key="line-view" />);
    groups.unshift(<ShortcutHelp key="keys" tooltips={tips} />, <Divider key="line-keys" />);
  }

  return (
    <InBarContext.Provider value={true}>
      {/* biome-ignore lint/a11y/useSemanticElements: a group of toolbar controls, not a form fieldset */}
      <div
        role="group"
        aria-label="Formatting"
        data-testid="format-ribbon"
        data-live={editor ? "true" : "false"}
        data-fold={fold}
        data-fit
        className="flex min-w-0 items-center gap-0.5 self-stretch"
      >
        {groups}
        {at(FOLD.colours) && (
          <LinkPicker
            editor={editor}
            current={marks.link}
            anchor={{ ref: more, open: linkOpen, onOpenChange: setLinkOpen }}
          />
        )}
        {at(FOLD.shortcuts) && (
          <ShortcutHelp anchor={{ ref: more, open: keysOpen, onOpenChange: setKeysOpen }} />
        )}
      </div>
    </InBarContext.Provider>
  );
}

function InsertButton({
  onOpen,
  tooltips,
  words,
}: {
  onOpen: (anchor: DOMRect) => void;
  tooltips: boolean;
  /** "Insert" beside the plus; without it, the plus alone, named for a screen reader and on hover. */
  words: boolean;
}) {
  const button = (
    <button
      type="button"
      data-testid="ribbon-insert"
      aria-label={words ? undefined : "Insert"}
      onMouseDown={keepCaret}
      onClick={(e) => onOpen(e.currentTarget.getBoundingClientRect())}
      className={cn(
        "inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-control text-ui font-medium text-text transition-colors duration-(--duration-instant) hover:bg-surface-muted xl:min-h-8",
        words ? "pr-3 pl-2" : "min-w-11 xl:min-w-8",
      )}
    >
      <Plus aria-hidden className="size-4 text-accent" strokeWidth={2.5} />
      {words && "Insert"}
    </button>
  );
  if (!tooltips) return button;
  return (
    <Tooltip content={words ? "Table, image, callout, drug card and more" : "Insert"}>
      {button}
    </Tooltip>
  );
}

/** A popover or menu chosen from "More", to open once it has closed. */
type Pending = "link" | "shortcuts" | "insert" | null;

interface FoldedColours {
  disabled: boolean;
  highlight: string | null;
  onHighlight: (token: ColorToken | null) => void;
  block: string | null;
  blockDisabled: boolean;
  onBlock: (token: ColorToken | null) => void;
  /** A link at the caret. */
  link: boolean;
}

/** One row of a menu: icon, words, and the key or a note at the end. */
function Row({
  icon,
  label,
  end,
  on,
}: {
  icon: ReactNode;
  label: string;
  end?: ReactNode;
  on?: boolean;
}) {
  return (
    <>
      <span
        className={cn(
          "flex size-5 items-center justify-center [&_svg]:size-4",
          on ? "text-accent" : "text-text-muted",
        )}
      >
        {icon}
      </span>
      <span className="flex-1">{label}</span>
      {end}
    </>
  );
}

/** A colour submenu: Default (or None) and the palette, the current one marked. */
function ColourSub({
  label,
  icon,
  disabled,
  current,
  none,
  look,
  onPick,
}: {
  label: string;
  icon: ReactNode;
  disabled: boolean;
  current: string | null;
  none: string;
  look: "mark" | "text";
  onPick: (token: ColorToken | null) => void;
}) {
  return (
    <DropdownMenu.Sub>
      <DropdownMenu.SubTrigger className={menuItemClass()} disabled={disabled}>
        <Row
          icon={icon}
          label={label}
          end={<ChevronRight aria-hidden className="size-4 text-text-muted" />}
        />
      </DropdownMenu.SubTrigger>
      <DropdownMenu.Portal>
        <DropdownMenu.SubContent sideOffset={4} collisionPadding={12} className={menuContentClass}>
          <DropdownMenu.Item className={menuItemClass()} onSelect={() => onPick(null)}>
            <span className="size-3.5 rounded-pill border border-border-strong" />
            {none}
          </DropdownMenu.Item>
          {COLOR_TOKENS.map((token) => (
            <DropdownMenu.Item
              key={token}
              className={menuItemClass()}
              onSelect={() => onPick(token)}
            >
              <span
                data-hue={token}
                className={cn(
                  "size-3.5 rounded-pill",
                  look === "mark" ? "border border-tone-border bg-tone-mark" : "bg-tone-solid",
                )}
              />
              <span className="flex-1">{HUE_LABEL[token]}</span>
              {current === token && <span className="text-caption text-text-muted">Now</span>}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.SubContent>
      </DropdownMenu.Portal>
    </DropdownMenu.Sub>
  );
}

/** What did not fit, as a menu. */
function MoreMenu({
  buttonRef,
  style,
  insert,
  groups,
  colours,
  shortcuts,
  onClosed,
}: {
  buttonRef: RefObject<HTMLButtonElement | null>;
  /** The block style, as a submenu, when its dropdown has folded too. */
  style: CaretTarget | null;
  /** "Insert…", which opens the insert menu. */
  insert: boolean;
  groups: ToolAction[][];
  colours: FoldedColours | null;
  /** The cheat sheet is in here too. */
  shortcuts: boolean;
  /** The menu has closed; a popover chosen from it opens now. */
  onClosed: (next: Pending) => void;
}) {
  const square = useToolSquareClass();
  const next = useRef<Pending>(null);
  const sections: ReactNode[] = [];
  const top: ReactNode[] = [];
  if (style) {
    const { label, disabled } = blockStyleOf(style);
    top.push(
      <DropdownMenu.Sub key="style">
        <DropdownMenu.SubTrigger
          className={menuItemClass()}
          disabled={disabled}
          data-testid="more-style"
        >
          <Row
            icon={<Type />}
            label={`Style: ${label}`}
            end={<ChevronRight aria-hidden className="size-4 text-text-muted" />}
          />
        </DropdownMenu.SubTrigger>
        <DropdownMenu.Portal>
          <DropdownMenu.SubContent
            sideOffset={4}
            collisionPadding={12}
            aria-label="Block styles"
            className={cn(menuContentClass, "w-64")}
          >
            <StyleItems target={style} />
          </DropdownMenu.SubContent>
        </DropdownMenu.Portal>
      </DropdownMenu.Sub>,
    );
  }
  if (insert)
    top.push(
      <DropdownMenu.Item
        key="insert"
        className={menuItemClass()}
        data-testid="more-insert"
        onSelect={() => {
          next.current = "insert";
        }}
      >
        <Row icon={<Plus />} label="Insert…" />
      </DropdownMenu.Item>,
    );
  if (top.length > 0) sections.push(top);
  for (const group of groups)
    sections.push(
      group.map((item) => (
        <DropdownMenu.Item
          key={item.id}
          disabled={item.disabled}
          className={menuItemClass()}
          onSelect={item.run}
          data-testid={`more-${item.id}`}
          data-on={item.pressed ? "true" : undefined}
        >
          <Row
            icon={item.icon}
            label={item.label}
            on={item.pressed}
            end={
              item.shortcut && <kbd className="text-caption text-text-muted">{item.shortcut}</kbd>
            }
          />
        </DropdownMenu.Item>
      )),
    );
  if (colours)
    sections.push([
      <ColourSub
        key="highlight"
        label="Highlight color"
        icon={<Highlighter />}
        disabled={colours.disabled}
        current={colours.highlight}
        none="No highlight"
        look="mark"
        onPick={colours.onHighlight}
      />,
      <ColourSub
        key="block"
        label="Block color"
        icon={<Palette />}
        disabled={colours.blockDisabled}
        current={colours.block}
        none="Default"
        look="text"
        onPick={colours.onBlock}
      />,
      <DropdownMenu.Item
        key="link"
        disabled={colours.disabled}
        className={menuItemClass()}
        data-testid="more-link"
        onSelect={() => {
          next.current = "link";
        }}
      >
        <Row icon={<Link2 />} label={colours.link ? "Edit link…" : "Link…"} on={colours.link} />
      </DropdownMenu.Item>,
    ]);
  if (shortcuts)
    sections.push(
      <DropdownMenu.Item
        key="shortcuts"
        className={menuItemClass()}
        data-testid="more-shortcuts"
        onSelect={() => {
          next.current = "shortcuts";
        }}
      >
        <Row icon={<CircleHelp />} label="Typing shortcuts" />
      </DropdownMenu.Item>,
    );
  return (
    <DropdownMenu.Root modal={false}>
      <Tooltip content="More formatting">
        <DropdownMenu.Trigger asChild>
          <button
            ref={buttonRef}
            type="button"
            aria-label="More formatting"
            data-testid="ribbon-more"
            onMouseDown={keepCaret}
            className={cn(
              square,
              "text-text-muted hover:bg-surface-muted hover:text-text data-[state=open]:bg-surface-muted",
            )}
          >
            <MoreHorizontal />
          </button>
        </DropdownMenu.Trigger>
      </Tooltip>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          collisionPadding={12}
          aria-label="More formatting"
          className={cn(
            menuContentClass,
            "max-h-(--radix-dropdown-menu-content-available-height) min-w-56 overflow-y-auto",
          )}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const chosen = next.current;
            next.current = null;
            onClosed(chosen);
          }}
        >
          {sections.map((section, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the sections are fixed in order
            <div key={i}>
              {i > 0 && <DropdownMenu.Separator className={menuSeparatorClass} />}
              {section}
            </div>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
