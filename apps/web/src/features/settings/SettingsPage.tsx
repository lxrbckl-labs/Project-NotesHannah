import {
  BookMarked,
  Bot,
  ChevronRight,
  LifeBuoy,
  Lightbulb,
  MessageCirclePlus,
  Palette,
  Trash2,
} from "lucide-react";
import { type ReactNode, useEffect } from "react";
import { Link, useLocation } from "react-router";
import { ThemeSwitch } from "../../app/ThemeSwitch";
import { Page } from "../../components/Page";
import { Card, CardTitle } from "../../components/ui/card";
import { useMe } from "../auth/useAuth";
import { LoveLetter } from "../letter/LoveLetter";
import { NotificationList } from "../notifications";
import { ChangePassword, SignOutControls } from "./Account";
import { ApiKeys } from "./ApiKeys";
import { BackgroundCard } from "./BackgroundCard";
import { HomeCard } from "./HomeCard";
import { InstructionsCard } from "./InstructionsCard";
import { KeyboardCard } from "./KeyboardCard";
import { NotificationTimeoutSetting } from "./NotificationTimeoutSetting";
import { SETTINGS_CARDS_ATTR } from "./SettingsContents";
import { TabBarCard } from "./TabBarCard";
import { UpdatePushSetting } from "./UpdatePushSetting";

function SettingsCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string | undefined;
  children: ReactNode;
}) {
  const id = `card-${title.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <Card as="section" aria-labelledby={id} padding="lg">
      <CardTitle id={id} title={title} description={description} />
      {children}
    </Card>
  );
}

/** A row that opens another screen: icon, name, chevron. */
function LinkRow({ to, icon, children }: { to: string; icon: ReactNode; children: string }) {
  return (
    <Link
      to={to}
      className="flex min-h-12 items-center gap-3 rounded-card border border-border bg-bg px-4 transition-colors duration-(--duration-instant) hover:border-border-strong hover:bg-surface-muted"
    >
      <span aria-hidden className="text-text-muted">
        {icon}
      </span>
      <span className="flex-1 text-ui font-medium">{children}</span>
      <ChevronRight size={16} aria-hidden className="text-text-muted" />
    </Link>
  );
}

export function SettingsPage() {
  const me = useMe();
  // A link to one card (the request dialog's "Manage" goes to #instructions) brings that card into view.
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash) return;
    document.getElementById(hash.slice(1))?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [hash]);
  return (
    <Page>
      {/* No title block: the sidebar entry she clicked already names the page (Alex, 2026-12-15). The
          heading stays for screen readers. */}
      <h1 className="sr-only">Settings</h1>
      {/* The right sidebar lists these cards by title (SettingsContents, drawn by the shell). */}
      <div className="grid gap-5" {...{ [SETTINGS_CARDS_ATTR]: "" }}>
        <SettingsCard title="Appearance" description="Follow your device, or pick light or dark.">
          <ThemeSwitch />
          <div className="mt-4">
            <LinkRow to="/design" icon={<Palette size={18} />}>
              Design reference
            </LinkRow>
          </div>
        </SettingsCard>

        <SettingsCard
          title="Notifications"
          description="What was done in your account. New ones also show in the corner until you close them."
        >
          <NotificationList className="max-h-[28rem]" showTitle={false} />
          <NotificationTimeoutSetting />
          <UpdatePushSetting />
        </SettingsCard>

        <InstructionsCard />

        <BackgroundCard />

        <HomeCard />

        <TabBarCard />

        <SettingsCard
          title="Account"
          description={
            me.data ? `Signed in as ${me.data.displayName} (${me.data.username}).` : undefined
          }
        >
          <SignOutControls />
        </SettingsCard>

        <SettingsCard title="Password" description="Changing it signs your other devices out.">
          <ChangePassword />
        </SettingsCard>

        <ApiKeys />

        {/* Phone only. On a tablet or a computer the left sidebar already lists these pages, so the card
            was a second copy of it (Alex, 2026-12-15). A phone has no sidebar, and for the Guide,
            References, Requests and Activity this card is the only way there. */}
        <div className="md:hidden">
          <SettingsCard title="Library">
            <div className="grid gap-2">
              <LinkRow to="/help" icon={<LifeBuoy size={18} />}>
                Guide
              </LinkRow>
              <LinkRow to="/concepts" icon={<Lightbulb size={18} />}>
                Concepts
              </LinkRow>
              <LinkRow to="/references" icon={<BookMarked size={18} />}>
                References
              </LinkRow>
              <LinkRow to="/requests" icon={<MessageCirclePlus size={18} />}>
                Requests
              </LinkRow>
              <LinkRow to="/activity" icon={<Bot size={18} />}>
                Activity
              </LinkRow>
              <LinkRow to="/trash" icon={<Trash2 size={18} />}>
                Trash
              </LinkRow>
            </div>
          </SettingsCard>
        </div>

        {/* Keys need a keyboard: shown from the tablet layout up, where the shortcuts work. */}
        <div className="hidden md:block">
          <KeyboardCard />
        </div>
      </div>
      {/* On a phone there is no sidebar, so the note for Hannah sits here, at the bottom right. */}
      <div className="mt-6 flex justify-end md:hidden">
        <LoveLetter />
      </div>
    </Page>
  );
}
