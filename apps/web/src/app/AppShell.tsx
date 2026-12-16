import {
  BookMarked,
  BookOpen,
  Bot,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  GraduationCap,
  Inbox,
  LifeBuoy,
  Lightbulb,
  LogOut,
  MessageCirclePlus,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Settings,
  Trash2,
} from "lucide-react";
import type { ReactNode } from "react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useMatch, useNavigate } from "react-router";
import { PillMark } from "../components/art/pills";
import { Badge } from "../components/ui/badge";
import { IconButton } from "../components/ui/button";
import { HotkeyTooltip, Tooltip } from "../components/ui/tooltip";
import { useMe, useSignOut } from "../features/auth/useAuth";
import { CalendarPanel, CalendarPanelProvider } from "../features/calendar/ui/panel";
import { ChangelogButton, UpdateNotice, WhatsNew } from "../features/changelog";
import { ConceptsPanel, ConceptsPanelProvider } from "../features/concepts/ui/panel";
import {
  HotkeyProvider,
  Kbd,
  ShortcutsDialog,
  useHotkey,
  useHotkeyAria,
} from "../features/hotkeys";
import { LoveLetter } from "../features/letter/LoveLetter";
import { LibraryDialogs, useLibraryDialogs } from "../features/library/dialogs";
import { LibraryTree } from "../features/library/LibraryTree";
import { PickNodesProvider } from "../features/library/pickNodes";
import { RightPanel } from "../features/library/RightPanel";
import { TreeStateProvider } from "../features/library/treeState";
import { AskProvider, useAsk } from "../features/mounts/ask";
import { NotificationCards, NotificationsButton } from "../features/notifications";
import { BackgroundLayers } from "../features/preferences/BackgroundLayers";
import { useBackgrounds } from "../features/preferences/useBackground";
import {
  useHomePage,
  useInstructions,
  useMarkTourSeen,
  usePreferences,
  useShortcutBadges,
  useTabOrder,
} from "../features/preferences/usePreferences";
import { ReferencesPanel, ReferencesPanelProvider } from "../features/references/panel";
import { InstructionsProvider } from "../features/requests/ui/instructions";
import { RequestsPanel, RequestsPanelProvider } from "../features/requests/ui/panel";
import { QuickFind } from "../features/search/QuickFind";
import { SettingsContents } from "../features/settings/SettingsContents";
import { TabStrip } from "../features/tabs/TabStrip";
import { useTabs } from "../features/tabs/useTabs";
import { TourProvider, useTour } from "../features/tour/Tour";
import { UploadProvider, useUploadPicker } from "../features/uploads/UploadProvider";
import { UploadTray } from "../features/uploads/UploadTray";
import { cn } from "../lib/cn";
import { readFlag, writeFlag } from "../lib/storage";
import { useBack } from "../lib/useBack";
import { useLayout } from "../lib/useMedia";
import { APP_VERSION } from "../lib/version";
import { NavBadge, useBadges } from "./badges";
import { HOME_DEFS } from "./home";
import { SideResize, useSideWidth } from "./SideResize";
import { SideSlide } from "./SideSlide";
import { useSidebarSplit } from "./sidebarSplit";
import { tabDirection } from "./tabDirection";
import { TAB_DEFS } from "./tabs";
import { usePageSlide } from "./usePageSlide";

// The guide's contents list, loaded with the guide: its text stays out of the first download.
const GuideContents = lazy(() =>
  import("../features/help/GuideToc").then((m) => ({ default: m.GuideContents })),
);

const SIDEBAR_KEY = "notes-sidebar";
const PANEL_KEY = "notes-panel";
const REQUESTS_PANEL_KEY = "notes-requests-panel";
const CONCEPTS_PANEL_KEY = "notes-concepts-panel";
const REFERENCES_PANEL_KEY = "notes-references-panel";
const CALENDAR_PANEL_KEY = "notes-calendar-panel";
const SECTIONS_PANEL_KEY = "notes-sections-panel";

/**
 * Three layouts. Phone: one pane and a bottom tab bar. Tablet: a collapsible sidebar tree beside
 * the content. Computer: sidebar, content and an optional right panel. Tablet and computer answer to
 * keyboard shortcuts (features/hotkeys); the computer also shows their badges, once she turned them on (Settings).
 */
export function AppShell() {
  const me = useMe();
  const layout = useLayout();
  const badges = useShortcutBadges();
  // Her saved instructions, handed to the request dialog wherever it opens.
  const instructions = useInstructions();
  const navigate = useNavigate();
  const markTourSeen = useMarkTourSeen();
  const tourSeen = () => markTourSeen.mutate();
  return (
    <HotkeyProvider enabled={layout !== "phone"} badges={layout === "computer" && badges}>
      <TreeStateProvider userId={me.data?.id ?? "unknown"}>
        <UploadProvider>
          <LibraryDialogs>
            <PickNodesProvider>
              <InstructionsProvider
                list={instructions}
                onManage={() => navigate("/settings#instructions")}
              >
                <AskProvider>
                  {/* The tour: started from the guide, and by itself the first time she signs in. */}
                  <TourProvider onEnd={tourSeen}>
                    <TourFirstTime />
                    <RequestsPanelProvider>
                      <ConceptsPanelProvider>
                        <ReferencesPanelProvider>
                          <CalendarPanelProvider>
                            <Shell />
                          </CalendarPanelProvider>
                        </ReferencesPanelProvider>
                      </ConceptsPanelProvider>
                    </RequestsPanelProvider>
                  </TourProvider>
                </AskProvider>
              </InstructionsProvider>
            </PickNodesProvider>
            <UploadTray />
          </LibraryDialogs>
        </UploadProvider>
      </TreeStateProvider>
    </HotkeyProvider>
  );
}

/** The widths the two sidebars start at (and return to on a double-click of their edge). */
const SIDEBAR_WIDTH = 264;
const PANEL_WIDTH = 288;

/**
 * Starts the tour once for an account that has never seen it. It waits for the server's answer (never
 * a guess), and it never starts under browser automation: the test suites sign in again and again,
 * and a tour over the page would be in the way of every one of them.
 */
function TourFirstTime() {
  const preferences = usePreferences();
  const tour = useTour();
  const started = useRef(false);
  const seen = preferences.isPlaceholderData ? true : (preferences.data?.tourSeen ?? true);
  useEffect(() => {
    if (seen || started.current || tour.running) return;
    if (typeof navigator !== "undefined" && navigator.webdriver) return;
    started.current = true;
    tour.start();
  }, [seen, tour]);
  return null;
}

function Shell() {
  const layout = useLayout();
  const [sidebarOpen, setSidebarOpen] = useState(() => readFlag(SIDEBAR_KEY, true));
  const [detailsOpen, setDetailsOpen] = useState(() => readFlag(PANEL_KEY, true));
  // The requests sidebar has its own memory: it holds that page's only controls, so it starts open even
  // if she has closed Details in the library.
  const [requestsOpen, setRequestsOpen] = useState(() => readFlag(REQUESTS_PANEL_KEY, true));
  // The concepts sidebar likewise: its kind filters are the page's only controls, so it starts open.
  const [conceptsOpen, setConceptsOpen] = useState(() => readFlag(CONCEPTS_PANEL_KEY, true));
  // The references sidebar likewise: its add button and filters are the page's controls, so it starts open.
  const [referencesOpen, setReferencesOpen] = useState(() => readFlag(REFERENCES_PANEL_KEY, true));
  // The calendar sidebar likewise: the picked day and what is coming up are the page's details, so it starts open.
  const [calendarOpen, setCalendarOpen] = useState(() => readFlag(CALENDAR_PANEL_KEY, true));
  // "On this page" on Settings and the guide has its own memory too: it shows where she is on a long page,
  // so it starts open even if she has closed Details in the library.
  const [sectionsOpen, setSectionsOpen] = useState(() => readFlag(SECTIONS_PANEL_KEY, true));
  const [findOpen, setFindOpen] = useState(false);
  usePageSlide();
  const backgroundPhotos = useBackgrounds().data ?? [];
  const [sidebarWidth, setSidebarWidth] = useSideWidth("notes-sidebar-width", SIDEBAR_WIDTH);
  const [panelWidth, setPanelWidth] = useSideWidth("notes-panel-width", PANEL_WIDTH);
  const match = useMatch("/library/:nodeId");

  useEffect(() => writeFlag(SIDEBAR_KEY, sidebarOpen), [sidebarOpen]);
  useEffect(() => writeFlag(PANEL_KEY, detailsOpen), [detailsOpen]);
  useEffect(() => writeFlag(REQUESTS_PANEL_KEY, requestsOpen), [requestsOpen]);
  useEffect(() => writeFlag(CONCEPTS_PANEL_KEY, conceptsOpen), [conceptsOpen]);
  useEffect(() => writeFlag(REFERENCES_PANEL_KEY, referencesOpen), [referencesOpen]);
  useEffect(() => writeFlag(CALENDAR_PANEL_KEY, calendarOpen), [calendarOpen]);
  useEffect(() => writeFlag(SECTIONS_PANEL_KEY, sectionsOpen), [sectionsOpen]);

  const showSidebar = layout !== "phone" && sidebarOpen;
  // Details belong to the library; a document, practice or the viewer want the width.
  const inLibraryPage = useMatch("/library/*");
  const inLibraryHome = useMatch("/library");
  const inLibrary = !!inLibraryPage || !!inLibraryHome;
  // On Settings the same sidebar lists the page's cards ("On this page"), since that page has grown long.
  const inSettings = !!useMatch("/settings");
  // The guide's contents live there too, in the same style.
  const inGuide = !!useMatch("/help");
  const inSections = inSettings || inGuide;
  // Her requests: the page's controls (New request, the filters) sit in the same sidebar.
  const inRequests = !!useMatch("/requests");
  // The concepts index (not a single concept's page): the kind filters sit in the sidebar too.
  const inConcepts = !!useMatch("/concepts");
  // The references page: its add button and filters sit in the sidebar as well.
  const inReferences = !!useMatch("/references");
  // The calendar page: the picked day's details and the upcoming exams sit in the sidebar.
  const inCalendar = !!useMatch("/calendar");
  const hasPanel =
    inLibrary || inSections || inRequests || inConcepts || inReferences || inCalendar;
  const panelOpen = inRequests
    ? requestsOpen
    : inConcepts
      ? conceptsOpen
      : inReferences
        ? referencesOpen
        : inCalendar
          ? calendarOpen
          : inSections
            ? sectionsOpen
            : detailsOpen;
  const setPanelOpen = inRequests
    ? setRequestsOpen
    : inConcepts
      ? setConceptsOpen
      : inReferences
        ? setReferencesOpen
        : inCalendar
          ? setCalendarOpen
          : inSections
            ? setSectionsOpen
            : setDetailsOpen;
  const showPanel = layout === "computer" && panelOpen && hasPanel;

  // The app's own shortcuts (features/hotkeys/registry.ts). The provider leaves them off on a phone.
  const [keysOpen, setKeysOpen] = useState(false);
  useHotkey("app.quickFind", () => setFindOpen((open) => !open));
  useHotkey("app.sidebar", () => setSidebarOpen((open) => !open));
  useHotkey("app.details", () => setPanelOpen((open) => !open), {
    enabled: layout === "computer" && hasPanel,
  });
  useHotkey("app.shortcuts", () => setKeysOpen((open) => !open));
  useAppHotkeys();
  const findKeys = useHotkeyAria("app.quickFind");
  // Her open tabs (features/tabs): several pages kept side by side. Not on a phone.
  const me = useMe();
  const tabs = useTabs(me.data?.id, layout !== "phone");
  const homePage = useHomePage();
  useHotkey("tabs.new", () => tabs.open(), { enabled: layout !== "phone" });
  useHotkey("tabs.close", () => tabs.close(tabs.active), {
    enabled: layout !== "phone" && tabs.tabs.length > 1,
  });
  useHotkey("tabs.next", () => tabs.step(1), {
    enabled: layout !== "phone" && tabs.tabs.length > 1,
  });
  useHotkey("tabs.previous", () => tabs.step(-1), {
    enabled: layout !== "phone" && tabs.tabs.length > 1,
  });

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-bg print:block print:h-auto print:overflow-visible">
      <a
        href="#main"
        className="sr-only z-(--z-skip) rounded-control bg-accent px-4 py-2 text-accent-contrast focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to content
      </a>
      {layout !== "phone" ? (
        // The header runs the whole width; both sidebars start under it. Left: the app's mark. Then one bar
        // that holds everything (the document toolbar's look): the two sidebar toggles, the search, her open
        // tabs, and the button for a new one. With one tab the search is a wide field; from two tabs on it
        // shrinks to its icon and the tabs take the room, scrolling sideways when they do not fit.
        // app-chrome: hidden while a document is in full screen (documents.css).
        <header className="app-chrome pt-safe px-safe border-b border-border bg-surface/80 backdrop-blur print:hidden">
          <div className="flex items-center gap-2 p-2">
            {/* The app's mark is the way home: to the place she chose in Settings ("Home page"). */}
            {/* Its hint also says which version of the app is running (lib/version.ts). */}
            <Tooltip content={`Home: ${HOME_DEFS[homePage].label} · v${APP_VERSION}`} side="bottom">
              <Link
                to={HOME_DEFS[homePage].to}
                aria-label={`Home: ${HOME_DEFS[homePage].label}`}
                data-testid="home-button"
                className="flex size-11 shrink-0 items-center justify-center rounded-control bg-accent text-accent-contrast transition-[filter] duration-(--duration-instant) hover:brightness-110 active:brightness-95 xl:size-9"
              >
                <PillMark size={20} />
              </Link>
            </Tooltip>
            <div
              role="toolbar"
              aria-label="App"
              data-testid="app-bar"
              className="flex min-w-0 flex-1 items-center gap-0.5 rounded-card border border-border-strong bg-surface p-1 shadow-card"
            >
              <IconButton
                aria-label={showSidebar ? "Hide sidebar" : "Show sidebar"}
                size="sm"
                variant="bare"
                tooltip="bottom"
                hotkey="app.sidebar"
                pressed={showSidebar}
                className={LIT}
                onClick={() => setSidebarOpen((open) => !open)}
              >
                {showSidebar ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
              </IconButton>
              <BarLine />
              {tabs.tabs.length > 1 ? (
                <>
                  <IconButton
                    aria-label="Quick find"
                    size="sm"
                    variant="bare"
                    tooltip="bottom"
                    hotkey="app.quickFind"
                    onClick={() => setFindOpen(true)}
                  >
                    <Search size={18} />
                  </IconButton>
                  <BarLine />
                  <TabStrip tabs={tabs} />
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setFindOpen(true)}
                  aria-keyshortcuts={findKeys}
                  className="relative flex h-11 min-w-0 flex-1 items-center justify-center gap-2.5 rounded-control px-3.5 text-ui text-text-muted transition-colors duration-(--duration-instant) hover:bg-surface-muted xl:h-8"
                >
                  <Search size={16} aria-hidden />
                  <span>Quick find</span>
                  {/* The badge every other one copies (features/hotkeys/Kbd.tsx); computer layout only. */}
                  <Kbd hotkey="app.quickFind" className="absolute right-2.5" />
                </button>
              )}
              <BarLine />
              <IconButton
                aria-label="New tab"
                size="sm"
                variant="bare"
                tooltip="bottom"
                hotkey="tabs.new"
                disabled={!tabs.canOpen}
                onClick={() => tabs.open()}
              >
                <Plus size={18} />
              </IconButton>
              <BarLine />
              {/* What was left for her about work done in her account (features/notifications). */}
              <NotificationsButton />
              {/* The details panel's button, at its own end of the bar: the right, where the panel is. */}
              {layout === "computer" && hasPanel ? (
                <>
                  <BarLine />
                  <IconButton
                    aria-label={
                      inRequests
                        ? panelOpen
                          ? "Hide requests panel"
                          : "Show requests panel"
                        : inConcepts
                          ? panelOpen
                            ? "Hide concepts panel"
                            : "Show concepts panel"
                          : inReferences
                            ? panelOpen
                              ? "Hide references panel"
                              : "Show references panel"
                            : inCalendar
                              ? panelOpen
                                ? "Hide calendar panel"
                                : "Show calendar panel"
                              : inSections
                                ? panelOpen
                                  ? "Hide sections panel"
                                  : "Show sections panel"
                                : panelOpen
                                  ? "Hide details panel"
                                  : "Show details panel"
                    }
                    size="sm"
                    variant="bare"
                    tooltip="bottom"
                    hotkey="app.details"
                    pressed={panelOpen}
                    className={LIT}
                    onClick={() => setPanelOpen((open) => !open)}
                  >
                    {panelOpen ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
                  </IconButton>
                </>
              ) : null}
            </div>
          </div>
        </header>
      ) : null}

      <div className="flex min-h-0 flex-1 print:block">
        <SideSlide open={showSidebar} side="left" className="app-chrome">
          {/* Her width, dragged from the inner edge and remembered in this browser (app/SideResize). */}
          <div className="relative flex" style={{ width: sidebarWidth }}>
            <Sidebar />
            <SideResize
              side="left"
              width={sidebarWidth}
              initial={SIDEBAR_WIDTH}
              onWidth={setSidebarWidth}
              label="Resize the sidebar"
            />
          </div>
        </SideSlide>

        <div className="relative flex min-w-0 flex-1 flex-col print:block">
          {/* Her own photos when she has added some (Settings, Background), behind the page area. */}
          {backgroundPhotos.length > 0 ? <BackgroundLayers photos={backgroundPhotos} /> : null}
          <main
            id="main"
            tabIndex={-1}
            className={cn(
              // `relative`: anything positioned inside a page (a hidden table for screen readers, a popover) is then
              // measured and clipped by this scrolling area. Without it such an element escaped and made the whole
              // window scroll past the app.
              "relative min-h-0 flex-1 overflow-y-auto outline-none print:overflow-visible print:bg-none",
              // The dotted grid, unless her own photos show through from behind (BackgroundLayers above).
              backgroundPhotos.length === 0 && "dot-grid",
              layout === "phone" && "px-safe clear-tabbar",
            )}
          >
            <Outlet />
          </main>

          {layout === "phone" ? <TabBar /> : null}
          {/* New notifications: cards in the corner until she closes them. */}
          <NotificationCards phone={layout === "phone"} />
          {/* An update went live while she was working; and, after the refresh, what is new (features/changelog). */}
          <UpdateNotice />
          <WhatsNew />
        </div>

        <SideSlide open={showPanel} side="right" className="app-chrome">
          <div className="relative flex" style={{ width: panelWidth }}>
            {inSettings ? (
              <SettingsContents />
            ) : inGuide ? (
              <Suspense fallback={null}>
                <GuideContents />
              </Suspense>
            ) : inRequests ? (
              <RequestsPanel />
            ) : inConcepts ? (
              <ConceptsPanel />
            ) : inReferences ? (
              <ReferencesPanel />
            ) : inCalendar ? (
              <CalendarPanel />
            ) : (
              <RightPanel nodeId={match?.params.nodeId} />
            )}
            <SideResize
              side="right"
              width={panelWidth}
              initial={PANEL_WIDTH}
              onWidth={setPanelWidth}
              label={
                inRequests
                  ? "Resize the requests panel"
                  : inConcepts
                    ? "Resize the concepts panel"
                    : inReferences
                      ? "Resize the references panel"
                      : inCalendar
                        ? "Resize the calendar panel"
                        : inSections
                          ? "Resize the sections panel"
                          : "Resize the details panel"
              }
            />
          </div>
        </SideSlide>
      </div>
      <GoToHotkeys />
      <QuickFind open={findOpen} onOpenChange={setFindOpen} />
      <ShortcutsDialog open={keysOpen} onOpenChange={setKeysOpen} />
    </div>
  );
}

/** A side-panel toggle while its panel is open: the soft accent used for chosen things, not IconButton's filled one. */
const LIT =
  "aria-pressed:bg-accent-soft! aria-pressed:text-accent! aria-pressed:hover:bg-accent-soft!";

/** A thin line between the groups of the header bar. */
function BarLine() {
  return <span aria-hidden className="-my-1 mx-1 w-px shrink-0 self-stretch bg-border-strong" />;
}

/** Where each "go to" pair leads. */
const GO_TO = [
  ["go.library", "/library"],
  ["go.practice", "/practice"],
  ["go.calendar", "/calendar"],
  ["go.search", "/search"],
  ["go.inbox", "/inbox"],
  ["go.settings", "/settings"],
  ["go.requests", "/requests"],
  ["go.concepts", "/concepts"],
  ["go.references", "/references"],
  ["go.activity", "/activity"],
  ["go.guide", "/help"],
  ["go.trash", "/trash"],
] as const;

/** The "go to" pairs, each a hotkey of its own while the shell is on screen. */
function GoToHotkeys() {
  return GO_TO.map(([id, to]) => <GoTo key={id} id={id} to={to} />);
}

function GoTo({ id, to }: { id: string; to: string }) {
  const navigate = useNavigate();
  useHotkey(id, () => navigate(to));
  return null;
}

/**
 * The shortcuts that work on every screen: back, a new request, uploads, the tour and a new term. A
 * screen with its own version (a library page asks about its item and uploads into it) registers the
 * same id, and its handler is used while it is open.
 */
function useAppHotkeys() {
  const back = useBack("/library");
  useHotkey("go.back", back);
  const ask = useAsk();
  useHotkey("app.ask", () => ask({ target: { type: "library" }, label: "your library" }));
  const pick = useUploadPicker();
  useHotkey("app.upload", () => pick({ nodeId: null, label: "the inbox" }));
  const tour = useTour();
  useHotkey("app.tour", () => tour.start());
  const dialogs = useLibraryDialogs();
  useHotkey("library.newTerm", () => dialogs.openCreate(null, "term"));
}

/** A sidebar link: icon, name, then at the trailing edge its count and its key. */
function NavItem({
  to,
  end,
  icon,
  hotkey,
  children,
  extra,
}: {
  to: string;
  end?: boolean;
  icon: ReactNode;
  hotkey: string;
  children: string;
  extra?: ReactNode;
}) {
  const keys = useHotkeyAria(hotkey);
  return (
    <NavLink to={to} end={end} className={linkClass} aria-keyshortcuts={keys}>
      {icon} {children}
      <span className="ml-auto flex items-center gap-1.5 empty:hidden">
        {extra}
        <Kbd hotkey={hotkey} />
      </span>
    </NavLink>
  );
}

/** A sidebar destination as an icon alone, named in its hint (with its key) and for a screen reader. */
function IconNav({
  to,
  label,
  hotkey,
  children,
}: {
  to: string;
  label: string;
  hotkey: string;
  children: ReactNode;
}) {
  const keys = useHotkeyAria(hotkey);
  return (
    <HotkeyTooltip hotkey={hotkey} content={label}>
      <NavLink
        to={to}
        aria-label={label}
        aria-keyshortcuts={keys}
        className={({ isActive }) =>
          cn(
            "flex size-11 shrink-0 items-center justify-center rounded-control transition-colors duration-(--duration-instant) xl:size-9",
            isActive
              ? "bg-accent-soft text-accent"
              : "text-text-muted hover:bg-surface-muted hover:text-text",
          )
        }
      >
        {children}
      </NavLink>
    </HotkeyTooltip>
  );
}

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "flex min-h-11 items-center gap-3 rounded-control px-3 text-ui font-medium transition-colors duration-(--duration-instant) xl:min-h-9",
    isActive ? "bg-accent-soft text-accent" : "text-text hover:bg-surface-muted",
  );

const MENU_KEY = "notes-sidebar-menu-collapsed";
const TERMS_KEY = "notes-sidebar-terms-collapsed";

/** A sidebar section's header, in the look of "Terms and courses": a button that opens and closes its body. */
function SectionToggle({
  testId,
  open,
  controls,
  onToggle,
  children,
}: {
  testId: string;
  open: boolean;
  controls: string;
  onToggle: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
      className="flex items-center gap-1 justify-self-start rounded-inline px-3 pt-1 pb-1.5 font-sans text-caption font-semibold uppercase tracking-wide text-text-muted hover:text-text"
    >
      {open ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
      {children}
    </button>
  );
}

function Sidebar() {
  const me = useMe();
  const signOut = useSignOut();
  const dialogs = useLibraryDialogs();
  const badges = useBadges();
  const newTermKeys = useHotkeyAria("library.newTerm");
  const terms = useRef<HTMLElement>(null);
  const split = useSidebarSplit(terms);
  const [menuCollapsed, setMenuCollapsed] = useState(() => readFlag(MENU_KEY, false));
  const [termsCollapsed, setTermsCollapsed] = useState(() => readFlag(TERMS_KEY, false));
  // Her dragged height only holds while both parts are open: a closed part leaves its room to the other.
  const sized = split.height !== null && !menuCollapsed && !termsCollapsed;
  return (
    <aside
      data-testid="sidebar"
      aria-label="Sidebar"
      // overflow-y-auto: in a very short window even the fixed parts (the links above and below the tree) do
      // not fit; then the whole sidebar scrolls, rather than growing past the window.
      className="pb-safe flex w-full min-w-0 flex-col overflow-y-auto border-r border-border bg-surface print:hidden"
    >
      <nav
        aria-label="Main"
        // Once she has sized the section below, these links take what is left and scroll if they must.
        className={cn("grid content-start gap-0.5 p-2", sized && "min-h-0 flex-1 overflow-y-auto")}
      >
        <SectionToggle
          testId="sidebar-menu-toggle"
          open={!menuCollapsed}
          controls="sidebar-menu-body"
          onToggle={() => {
            writeFlag(MENU_KEY, !menuCollapsed);
            setMenuCollapsed(!menuCollapsed);
          }}
        >
          Menu
        </SectionToggle>
        <div id="sidebar-menu-body" hidden={menuCollapsed} className="grid content-start gap-0.5">
          <NavItem to="/library" end icon={<BookOpen size={18} aria-hidden />} hotkey="go.library">
            Library
          </NavItem>
          <NavItem
            to="/practice"
            icon={<GraduationCap size={18} aria-hidden />}
            hotkey="go.practice"
            extra={<NavBadge count={badges.practice} label="cards due" />}
          >
            Practice
          </NavItem>
          <NavItem
            to="/calendar"
            icon={<CalendarDays size={18} aria-hidden />}
            hotkey="go.calendar"
          >
            Calendar
          </NavItem>
          <NavItem
            to="/inbox"
            icon={<Inbox size={18} aria-hidden />}
            hotkey="go.inbox"
            extra={<NavBadge count={badges.inbox} label="files in the inbox" />}
          >
            Inbox
          </NavItem>
          <NavItem to="/concepts" icon={<Lightbulb size={18} aria-hidden />} hotkey="go.concepts">
            Concepts
          </NavItem>
          <NavItem
            to="/references"
            icon={<BookMarked size={18} aria-hidden />}
            hotkey="go.references"
          >
            References
          </NavItem>
          <NavItem
            to="/requests"
            icon={<MessageCirclePlus size={18} aria-hidden />}
            hotkey="go.requests"
            extra={<NavBadge count={badges.requests} label="open requests" />}
          >
            Requests
          </NavItem>
          <NavItem to="/activity" icon={<Bot size={18} aria-hidden />} hotkey="go.activity">
            Activity
          </NavItem>
          <NavItem to="/trash" icon={<Trash2 size={18} aria-hidden />} hotkey="go.trash">
            Trash
          </NavItem>
        </div>
      </nav>

      {/* Terms and courses is a part of its own, with a top edge to drag: taller for a long term,
          shorter to keep the links above in view. Her height is kept on this device. */}
      <section
        ref={terms}
        aria-label="Terms and courses"
        data-testid="terms-section"
        style={sized ? { height: split.height ?? undefined } : undefined}
        className={cn(
          "flex flex-col border-t border-border",
          termsCollapsed ? "shrink-0" : "min-h-32",
          !termsCollapsed && (sized ? "shrink-0" : "flex-1"),
        )}
      >
        {/* biome-ignore lint/a11y/useSemanticElements: a draggable splitter, not a rule */}
        <div
          hidden={termsCollapsed || menuCollapsed}
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize Terms and courses"
          aria-valuenow={split.height ?? undefined}
          tabIndex={0}
          data-testid="terms-resize"
          onPointerDown={split.onPointerDown}
          onDoubleClick={split.reset}
          onKeyDown={split.onKeyDown}
          className="-mt-1 h-2 shrink-0 cursor-row-resize touch-none transition-colors duration-(--duration-instant) hover:bg-accent/40 focus-visible:bg-accent/60 focus-visible:outline-none"
        />
        <div className="flex shrink-0 items-center justify-between px-5 pt-2 pb-1.5">
          <h2 className="min-w-0 font-sans text-caption font-semibold uppercase tracking-wide text-text-muted">
            <button
              type="button"
              data-testid="sidebar-terms-toggle"
              aria-expanded={!termsCollapsed}
              aria-controls="sidebar-terms-body"
              onClick={() => {
                writeFlag(TERMS_KEY, !termsCollapsed);
                setTermsCollapsed(!termsCollapsed);
              }}
              className="flex items-center gap-1 rounded-inline uppercase tracking-wide hover:text-text"
            >
              {termsCollapsed ? (
                <ChevronRight size={14} aria-hidden />
              ) : (
                <ChevronDown size={14} aria-hidden />
              )}
              Terms and courses
            </button>
          </h2>
          <Tooltip content="New term" hotkey="library.newTerm">
            <button
              type="button"
              onClick={() => dialogs.openCreate(null, "term")}
              aria-label="New term"
              aria-keyshortcuts={newTermKeys}
              className="hit-area flex size-6 items-center justify-center rounded-inline text-accent hover:bg-accent-soft"
            >
              <Plus size={16} aria-hidden />
            </button>
          </Tooltip>
        </div>
        {/* At least a few rows tall, so the tree is never squeezed to nothing. */}
        <div
          id="sidebar-terms-body"
          hidden={termsCollapsed}
          className="min-h-0 flex-1 overflow-y-auto pb-3"
        >
          <LibraryTree />
        </div>
      </section>

      {/* One row of icons: the guide, settings, signing out and the changelog, and at the far side Alex's note to Hannah
          (features/letter). Each is named in its hint, with its key. */}
      <div className="flex items-center gap-0.5 border-t border-border p-2">
        <IconNav to="/help" label="Guide" hotkey="go.guide">
          <LifeBuoy size={18} aria-hidden />
        </IconNav>
        <IconNav to="/settings" label="Settings" hotkey="go.settings">
          <Settings size={18} aria-hidden />
        </IconNav>
        <IconButton
          variant="bare"
          label={`Sign out${me.data ? ` ${me.data.displayName}` : ""}`}
          onClick={() => void signOut()}
        >
          <LogOut size={18} aria-hidden />
        </IconButton>
        <ChangelogButton />
        <LoveLetter className="ml-auto" />
      </div>
    </aside>
  );
}

/** Longer than the slide itself (260ms in styles.css), with room for a slow device to start it. */
const TAB_SLIDE_MS = 700;

function TabBar() {
  const badges = useBadges();
  // Her order, from Settings. The slide direction below is measured against the same list.
  const order = useTabOrder();
  const tabs = order.map((id) => ({ id, ...TAB_DEFS[id] }));
  const tabPaths = tabs.map((t) => t.to);
  const slideTimer = useRef<number | undefined>(undefined);
  const count: Record<string, number> = { "/practice": badges.practice, "/inbox": badges.inbox };
  return (
    <nav
      data-testid="tab-bar"
      aria-label="Primary"
      className="app-chrome vt-tabbar pb-safe px-safe fixed inset-x-0 bottom-0 z-(--z-nav) border-t border-border bg-surface/95 backdrop-blur print:hidden"
    >
      <ul className="flex">
        {tabs.map(({ id, to, label, icon: Icon }) => (
          <li key={id} className="flex-1">
            <NavLink
              to={to}
              // The new page slides in from the side of the tab she tapped (styles.css, "Tab changes").
              viewTransition
              // The address bar, not React state: a tap during a transition must still read where she is now.
              onClick={() => {
                const root = document.documentElement;
                root.dataset.tabDir = tabDirection(tabPaths, window.location.pathname, to);
                // The slide's layers exist only for the length of the slide.
                root.classList.add("tab-sliding");
                window.clearTimeout(slideTimer.current);
                slideTimer.current = window.setTimeout(
                  () => root.classList.remove("tab-sliding"),
                  TAB_SLIDE_MS,
                );
              }}
              className={({ isActive }) =>
                cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 text-caption font-medium",
                  isActive ? "text-accent" : "text-text-muted",
                )
              }
            >
              <span className="relative">
                <Icon size={22} aria-hidden />
                {(count[to] ?? 0) > 0 ? (
                  <span
                    aria-hidden="true"
                    title={`${count[to]} waiting`}
                    className="absolute -right-3 -top-1.5"
                  >
                    <Badge
                      variant="solid"
                      hue="accent"
                      size="sm"
                      className="min-w-4 justify-center px-1"
                    >
                      {count[to]}
                    </Badge>
                  </span>
                ) : null}
              </span>
              {label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
