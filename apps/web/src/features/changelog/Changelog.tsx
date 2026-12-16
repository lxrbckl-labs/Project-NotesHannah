import { type Release, releaseFor, releasesUpTo } from "@notes/schema";
import { RefreshCw, ScrollText, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button, IconButton } from "../../components/ui/button";
import { Modal } from "../../components/ui/dialog";
import { cn } from "../../lib/cn";
import { APP_VERSION } from "../../lib/version";
import { useUpdate } from "./useUpdate";

/** "2026-12-15" as "December 15, 2026", read as a plain calendar day (no time zone shift). */
function day(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y ?? 0, (m ?? 1) - 1, d ?? 1).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/** One release: its version and day, its name, and what changed. */
export function ReleaseNotes({ release, current }: { release: Release; current?: boolean }) {
  return (
    <article data-testid="release" data-version={release.version}>
      <p className="flex flex-wrap items-center gap-x-2 text-caption text-text-muted">
        <span className="font-semibold text-text">Version {release.version}</span>
        <span>{day(release.date)}</span>
        {current ? (
          <span className="rounded-pill bg-accent-soft px-2 py-0.5 font-medium text-accent">
            You are on this one
          </span>
        ) : null}
      </p>
      <h3 className="mt-1 font-semibold">{release.title}</h3>
      <ul className="mt-2 grid list-disc gap-1.5 pl-5 text-ui">
        {release.changes.map((change) => (
          <li key={change}>{change}</li>
        ))}
      </ul>
    </article>
  );
}

/** Every update up to the version this page runs, newest first. */
export function ChangelogDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const releases = releasesUpTo(APP_VERSION);
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Changelog"
      description={`What changed in each update. You are on version ${APP_VERSION}.`}
      wide
    >
      <div data-testid="changelog" className="grid gap-3">
        {releases.length === 0 ? (
          <p className="text-text-muted">Nothing has been written down yet.</p>
        ) : (
          releases.map((r) => (
            // A card for each update, so it is plain where one ends and the next begins.
            <div key={r.version} className="rounded-card border border-border bg-bg p-4">
              <ReleaseNotes release={r} current={r.version === APP_VERSION} />
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}

/** The changelog button in the row of icons at the bottom of the sidebar. */
export function ChangelogButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton
        variant="bare"
        label="Changelog"
        data-testid="changelog-button"
        onClick={() => setOpen(true)}
      >
        <ScrollText size={18} aria-hidden />
      </IconButton>
      <ChangelogDialog open={open} onOpenChange={setOpen} />
    </>
  );
}

/** The changes of one release, in a dialog of its own. */
function ReleaseDialog({
  release,
  title,
  description,
  open,
  onOpenChange,
  footer,
}: {
  release: Release;
  title: string;
  description: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  footer?: React.ReactNode;
}) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={footer}
    >
      <div data-testid="whats-new">
        <ReleaseNotes release={release} />
      </div>
    </Modal>
  );
}

/**
 * The notice that an update went live while she was working: a bar under the app's header that says so,
 * shows what changed, and refreshes the page. Her work is saved as she goes, so refreshing loses nothing;
 * she may also put the notice away and refresh when she likes. It comes back for the next update.
 */
export function UpdateNotice() {
  const update = useUpdate();
  const [hidden, setHidden] = useState<string | null>(null);
  const [showing, setShowing] = useState(false);
  if (!update || hidden === update.version) return null;
  const refresh = () => window.location.reload();
  return (
    <>
      <section
        aria-label="An update is ready"
        role="status"
        data-testid="update-notice"
        className={cn(
          "anim-pop fixed left-1/2 top-[calc(4rem+env(safe-area-inset-top))] z-(--z-toast) flex w-[min(34rem,calc(100vw-1.5rem))] -translate-x-1/2 flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-border bg-surface p-3 pl-3.5 text-ui shadow-pop print:hidden",
        )}
      >
        <RefreshCw size={18} className="shrink-0 text-accent" aria-hidden />
        <p className="min-w-0 flex-1 basis-48">
          <span className="font-semibold">Notes was updated to version {update.version}.</span>{" "}
          <span className="text-text-muted">Refresh the page to get it.</span>
        </p>
        <div className="ml-auto flex items-center gap-1.5">
          {update.release ? (
            <Button size="sm" onClick={() => setShowing(true)}>
              What changed
            </Button>
          ) : null}
          <Button size="sm" variant="primary" onClick={refresh}>
            Refresh
          </Button>
          <IconButton
            label="Not now"
            size="sm"
            variant="bare"
            tooltip={false}
            onClick={() => setHidden(update.version)}
          >
            <X size={16} />
          </IconButton>
        </div>
      </section>
      {update.release ? (
        <ReleaseDialog
          release={update.release}
          title={`What changed in ${update.version}`}
          description="Refresh the page to get these changes."
          open={showing}
          onOpenChange={setShowing}
          footer={
            <>
              <Button data-cancel onClick={() => setShowing(false)}>
                Not now
              </Button>
              <Button variant="primary" onClick={refresh}>
                Refresh
              </Button>
            </>
          }
        />
      ) : null}
    </>
  );
}

/** The last version whose "What's new" this browser has shown. */
export const SEEN_VERSION_KEY = "notes-seen-version";

/**
 * "What's new", once, the first time a page loads on a newer version than this browser last saw. A browser
 * that has never opened the app is shown nothing: everything is new to it.
 */
export function WhatsNew() {
  const [release, setRelease] = useState<Release | null>(null);
  useEffect(() => {
    let seen: string | null = null;
    try {
      seen = localStorage.getItem(SEEN_VERSION_KEY);
      localStorage.setItem(SEEN_VERSION_KEY, APP_VERSION);
    } catch {
      return;
    }
    if (seen && seen !== APP_VERSION) setRelease(releaseFor(APP_VERSION));
  }, []);
  if (!release) return null;
  return (
    <ReleaseDialog
      release={release}
      title="What's new"
      description={`Notes was updated to version ${release.version}.`}
      open
      onOpenChange={(open) => {
        if (!open) setRelease(null);
      }}
      footer={
        <Button variant="primary" onClick={() => setRelease(null)}>
          Got it
        </Button>
      }
    />
  );
}
