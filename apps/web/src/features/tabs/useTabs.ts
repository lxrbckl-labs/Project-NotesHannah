import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router";
import { setTabBack, type TabBackStep } from "../../lib/tabBack";
import {
  activateTab,
  arriveByHistory,
  backTarget,
  canOpen,
  closeTab,
  HOME,
  inAppPath,
  initialTabs,
  openTab,
  parseTabs,
  returnToOpener,
  setActivePath,
  setTitle,
  type TabsState,
} from "./model";
import { OPEN_TAB_EVENT, type OpenTabDetail } from "./openInTab";

const key = (userId: string) => `notes-tabs:${userId}`;

function load(userId: string, here: string): TabsState {
  let saved: TabsState | null = null;
  try {
    saved = parseTabs(localStorage.getItem(key(userId)));
  } catch {
    // Blocked storage: tabs then last only as long as the window.
  }
  // The address she opened wins: the tab that was on screen moves to it.
  return saved ? setActivePath(saved, here) : initialTabs(here);
}

/** The scrolling area of the shell (AppShell's <main>). */
const scroller = () => document.getElementById("main");

/**
 * Her open tabs (model.ts), kept in step with the address bar and remembered in this browser, per
 * account. One instance, in the shell. `enabled` is off on a phone: one page at a time there.
 */
export function useTabs(userId: string | undefined, enabled: boolean) {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const here = location.pathname + location.search + location.hash;
  const [state, setState] = useState<TabsState>(() => initialTabs(here));
  const stateRef = useRef(state);
  stateRef.current = state;
  const loadedFor = useRef<string | null>(null);
  /** Where each tab was scrolled to when she left it. */
  const scroll = useRef(new Map<string, number>());
  const restore = useRef<string | null>(null);
  /** Why the address is about to change, when the tabs themselves changed it. */
  const pending = useRef<"switch" | "back" | null>(null);
  /**
   * How many of the browser's last history entries are this tab's own trail, in order (links followed
   * since the last tab change). While it is above zero, back can be the browser's own step back, which
   * keeps a list's state; otherwise the tab goes to the page by address.
   */
  const linear = useRef(0);

  const apply = useCallback((next: TabsState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  // Her saved tabs, once the account is known.
  // biome-ignore lint/correctness/useExhaustiveDependencies: read once per account, at the address of that moment
  useEffect(() => {
    if (!userId || loadedFor.current === userId) return;
    loadedFor.current = userId;
    apply(load(userId, here));
  }, [userId]);

  useEffect(() => {
    if (!userId || loadedFor.current !== userId) return;
    try {
      localStorage.setItem(key(userId), JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [state, userId]);

  // The address changed: the active tab is now there. After a tab change, put its scroll position back.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the kind of navigation is read when the address changes
  useEffect(() => {
    const why = pending.current;
    pending.current = null;
    const before = stateRef.current;
    if (why === "switch") {
      linear.current = 0;
      apply(setActivePath(before, here));
    } else if (why === "back") {
      linear.current = 0;
      apply(setActivePath(before, here, "back"));
    } else if (navigationType === "PUSH") {
      const next = setActivePath(before, here, "push");
      if (next !== before) linear.current += 1;
      apply(next);
    } else if (navigationType === "POP") {
      const target = backTarget(before);
      const inTrail = target?.type === "trail" && target.path === here;
      linear.current = inTrail ? Math.max(0, linear.current - 1) : 0;
      const next = arriveByHistory(before, here);
      // Back to the tab this one was opened from: that tab is on screen now, at its own scroll position.
      if (next.active !== before.active) restore.current = next.active;
      apply(next);
    } else apply(setActivePath(before, here));
    const id = restore.current;
    restore.current = null;
    const top = id ? scroll.current.get(id) : undefined;
    if (!top) return;
    // The page may still be loading its content: keep trying for a moment, until it is tall enough.
    let tries = 0;
    let frame = 0;
    const attempt = () => {
      const el = scroller();
      if (el) {
        el.scrollTop = top;
        if (Math.abs(el.scrollTop - top) < 2 || tries++ > 90) return;
      }
      frame = requestAnimationFrame(attempt);
    };
    frame = requestAnimationFrame(attempt);
    return () => cancelAnimationFrame(frame);
  }, [here, apply]);

  // The tab's name: the page's own heading, as soon as it has one.
  // biome-ignore lint/correctness/useExhaustiveDependencies: start again on every page and tab change
  useEffect(() => {
    if (!enabled) return;
    const el = scroller();
    if (!el) return;
    const id = stateRef.current.active;
    const read = () => {
      const heading = el.querySelector("h1")?.textContent;
      if (heading && stateRef.current.active === id) apply(setTitle(stateRef.current, id, heading));
    };
    read();
    const observer = new MutationObserver(read);
    observer.observe(el, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [here, state.active, enabled, apply]);

  const leave = useCallback(() => {
    const el = scroller();
    if (el) scroll.current.set(stateRef.current.active, el.scrollTop);
  }, []);

  const select = useCallback(
    (id: string) => {
      const tab = stateRef.current.tabs.find((t) => t.id === id);
      if (!tab || id === stateRef.current.active) return;
      leave();
      restore.current = id;
      pending.current = "switch";
      apply(activateTab(stateRef.current, id));
      navigate(tab.path);
    },
    [apply, leave, navigate],
  );

  const open = useCallback(
    (
      path: string = HOME,
      options: { title?: string; activate?: boolean; opener?: string } = {},
    ) => {
      const before = stateRef.current;
      if (!canOpen(before)) return;
      if (options.activate !== false) {
        leave();
        pending.current = "switch";
      }
      apply(openTab(before, path, options));
      if (options.activate !== false) navigate(path);
    },
    [apply, leave, navigate],
  );

  const close = useCallback(
    (id: string) => {
      const before = stateRef.current;
      const next = closeTab(before, id);
      if (next === before) return;
      scroll.current.delete(id);
      apply(next);
      if (next.active !== before.active) {
        restore.current = next.active;
        const tab = next.tabs.find((t) => t.id === next.active);
        if (tab) {
          pending.current = "switch";
          navigate(tab.path);
        }
      }
    },
    [apply, navigate],
  );

  /**
   * Back, inside the tab on screen: to the page she came from in this tab; from a tab she has not moved in,
   * to the tab it was opened from (this one closes). "none" when the tab has nowhere to go back to.
   */
  const back = useCallback((): TabBackStep => {
    const before = stateRef.current;
    const target = backTarget(before);
    if (!target) return "none";
    if (target.type === "trail") {
      if (linear.current > 0) navigate(-1);
      else {
        pending.current = "back";
        navigate(target.path);
      }
      return "done";
    }
    scroll.current.delete(before.active);
    restore.current = target.tab.id;
    pending.current = "switch";
    apply(returnToOpener(before));
    navigate(target.tab.path);
    return "done";
  }, [apply, navigate]);

  useEffect(() => {
    if (!enabled) return;
    setTabBack(back);
    return () => setTabBack(null);
  }, [enabled, back]);

  // Command or Control and a click, or the middle button, on a link to a page of the app: open it in a tab
  // here, behind the current page, instead of a new browser tab.
  useEffect(() => {
    if (!enabled) return;
    const onClick = (event: MouseEvent) => {
      const middle = event.type === "auxclick" && event.button === 1;
      const withKey =
        event.type === "click" && event.button === 0 && (event.metaKey || event.ctrlKey);
      if (!middle && !withKey) return;
      if (event.defaultPrevented || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.(
        "a[href]",
      ) as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const path = inAppPath(anchor.href, window.location.origin);
      if (!path || !canOpen(stateRef.current)) return;
      event.preventDefault();
      event.stopPropagation();
      const name = (anchor.getAttribute("aria-label") ?? anchor.textContent ?? "").trim();
      open(path, {
        activate: false,
        opener: stateRef.current.active,
        title: name.length > 0 && name.length <= 80 ? name : undefined,
      });
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("auxclick", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("auxclick", onClick, true);
    };
  }, [enabled, open]);

  // A request from outside the shell's hooks (openInTab.ts): a new tab on that page, shown at once. On a
  // phone, or at the tab limit, the page opens where she is.
  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<OpenTabDetail>).detail;
      const path = detail?.path ? inAppPath(detail.path, window.location.origin) : null;
      if (!path) return;
      detail.handled = true;
      if (enabled && canOpen(stateRef.current)) {
        open(path, {
          opener: stateRef.current.active,
          ...(detail.title ? { title: detail.title } : {}),
        });
      } else navigate(path);
    };
    window.addEventListener(OPEN_TAB_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_TAB_EVENT, onOpen);
  }, [enabled, open, navigate]);

  /** The tab to the right (1) or the left (-1), going round at the ends. */
  const step = useCallback(
    (by: 1 | -1) => {
      const { tabs, active } = stateRef.current;
      const next = tabs[(tabs.findIndex((t) => t.id === active) + by + tabs.length) % tabs.length];
      if (next) select(next.id);
    },
    [select],
  );

  return {
    tabs: state.tabs,
    active: state.active,
    canOpen: canOpen(state),
    select,
    open,
    close,
    step,
  };
}

export type TabsApi = ReturnType<typeof useTabs>;
