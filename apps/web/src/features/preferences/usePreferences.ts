import {
  type BackgroundInterval,
  DEFAULT_BACKGROUND_INTERVAL,
  DEFAULT_HOME_PAGE,
  DEFAULT_TAB_ORDER,
  type HomePage,
  type Preferences,
  resolveTabOrder,
  type SavedInstruction,
  type TabId,
} from "@notes/schema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useToast } from "../../components/ui/toast";
import { api } from "../../lib/api";
import { useMe } from "../auth/useAuth";

export const preferencesKey = ["preferences"] as const;

/**
 * The saved order is also kept in this browser, one entry per account, so the tab bar can draw in her order
 * on the very first frame, before the request for her preferences has come back. The server stays the truth:
 * whatever it answers replaces this copy.
 */
const mirrorKey = (userId: string) => `notes-tab-order:${userId}`;

export function readTabOrderMirror(userId: string | undefined): TabId[] | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(mirrorKey(userId));
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? resolveTabOrder(parsed) : null;
  } catch {
    return null;
  }
}

function writeTabOrderMirror(userId: string | undefined, order: readonly TabId[]): void {
  if (!userId) return;
  try {
    localStorage.setItem(mirrorKey(userId), JSON.stringify(order));
  } catch {
    // storage blocked: the server copy still follows her
  }
}

/** Her preferences: cached, and shown from the local copy while the first answer is on its way. */
export function usePreferences() {
  const me = useMe();
  const userId = me.data?.id;
  const mirrored = readTabOrderMirror(userId);
  const query = useQuery({
    queryKey: preferencesKey,
    queryFn: api.preferences,
    staleTime: 5 * 60_000,
    ...(mirrored
      ? {
          // Until the server answers, assume the tour was seen: it must not start on a guess.
          placeholderData: {
            tabOrder: mirrored,
            instructions: [],
            tourSeen: true,
            shortcutBadges: false,
            homePage: DEFAULT_HOME_PAGE,
            notificationTimeout: null,
            backgroundInterval: DEFAULT_BACKGROUND_INTERVAL,
          } satisfies Preferences,
        }
      : {}),
  });
  const data = query.data;
  const real = !query.isPlaceholderData;
  useEffect(() => {
    if (data && real) writeTabOrderMirror(userId, data.tabOrder);
  }, [data, real, userId]);
  return query;
}

/** The order the phone's tab bar is drawn in. Always complete; the default until she has chosen. */
export function useTabOrder(): readonly TabId[] {
  return usePreferences().data?.tabOrder ?? DEFAULT_TAB_ORDER;
}

/**
 * Save her tab order (`null` puts the default back). The bar changes at once; if the server refuses, the
 * old order comes back and a toast says why.
 */
export function useSaveTabOrder() {
  const client = useQueryClient();
  const toast = useToast();
  const me = useMe();
  const userId = me.data?.id;
  return useMutation({
    mutationFn: (order: readonly TabId[] | null) =>
      api.updatePreferences({ tabOrder: order ? [...order] : null }),
    onMutate: async (order) => {
      await client.cancelQueries({ queryKey: preferencesKey });
      const before = client.getQueryData<Preferences>(preferencesKey);
      const next = resolveTabOrder(order);
      client.setQueryData<Preferences>(preferencesKey, {
        tabOrder: next,
        instructions: before?.instructions ?? [],
        tourSeen: before?.tourSeen ?? true,
        shortcutBadges: before?.shortcutBadges ?? false,
        homePage: before?.homePage ?? DEFAULT_HOME_PAGE,
        notificationTimeout: before?.notificationTimeout ?? null,
        backgroundInterval: before?.backgroundInterval ?? DEFAULT_BACKGROUND_INTERVAL,
      });
      writeTabOrderMirror(userId, next);
      return { before };
    },
    onError: (error, _order, context) => {
      if (context?.before) {
        client.setQueryData(preferencesKey, context.before);
        writeTabOrderMirror(userId, context.before.tabOrder);
      } else {
        void client.invalidateQueries({ queryKey: preferencesKey });
      }
      toast.error(error);
    },
    onSuccess: (saved) => {
      client.setQueryData(preferencesKey, saved);
      writeTabOrderMirror(userId, saved.tabOrder);
    },
  });
}

/** Her saved instructions for agent requests; empty until she writes one. */
export function useInstructions(): readonly SavedInstruction[] {
  const query = usePreferences();
  // The placeholder shown before the first answer has no instructions: wait for the real one.
  return query.isPlaceholderData ? [] : (query.data?.instructions ?? []);
}

/** Save the whole list of instructions (add, change, delete and reorder all go through this). */
export function useSaveInstructions() {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (list: readonly SavedInstruction[]) =>
      api.updatePreferences({ instructions: [...list] }),
    onSuccess: (saved) => client.setQueryData(preferencesKey, saved),
    onError: (error) => toast.error(error),
  });
}

/** Remember that she has finished or skipped the tour, so it does not start by itself again. */
export function useMarkTourSeen() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.updatePreferences({ tourSeen: true }),
    onMutate: () => {
      const before = client.getQueryData<Preferences>(preferencesKey);
      if (before) client.setQueryData<Preferences>(preferencesKey, { ...before, tourSeen: true });
    },
    onSuccess: (saved) => client.setQueryData(preferencesKey, saved),
  });
}

/** Whether the keyboard shortcut badges show (Settings, "Keyboard shortcuts"); off by default. */
export function useShortcutBadges(): boolean {
  return usePreferences().data?.shortcutBadges ?? false;
}

/** Show or hide the shortcut badges. The change shows at once; a refusal puts it back with a toast. */
export function useSaveShortcutBadges() {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (on: boolean) => api.updatePreferences({ shortcutBadges: on }),
    onMutate: async (on) => {
      await client.cancelQueries({ queryKey: preferencesKey });
      const before = client.getQueryData<Preferences>(preferencesKey);
      if (before)
        client.setQueryData<Preferences>(preferencesKey, { ...before, shortcutBadges: on });
      return { before };
    },
    onError: (error, _on, context) => {
      if (context?.before) client.setQueryData(preferencesKey, context.before);
      else void client.invalidateQueries({ queryKey: preferencesKey });
      toast.error(error);
    },
    onSuccess: (saved) => client.setQueryData(preferencesKey, saved),
  });
}

/** Seconds before a notification's corner card closes by itself (Settings, "Notifications"); null is never. */
export function useNotificationTimeout(): number | null {
  return usePreferences().data?.notificationTimeout ?? null;
}

/** Choose how long a notification's card stays. The change shows at once; a refusal puts it back with a toast. */
export function useSaveNotificationTimeout() {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (seconds: number | null) => api.updatePreferences({ notificationTimeout: seconds }),
    onMutate: async (seconds) => {
      await client.cancelQueries({ queryKey: preferencesKey });
      const before = client.getQueryData<Preferences>(preferencesKey);
      if (before) {
        client.setQueryData<Preferences>(preferencesKey, {
          ...before,
          notificationTimeout: seconds,
        });
      }
      return { before };
    },
    onError: (error, _seconds, context) => {
      if (context?.before) client.setQueryData(preferencesKey, context.before);
      else void client.invalidateQueries({ queryKey: preferencesKey });
      toast.error(error);
    },
    onSuccess: (saved) => client.setQueryData(preferencesKey, saved),
  });
}

/** The page the app's mark in the header leads to (Settings, "Home page"); the library by default. */
export function useHomePage(): HomePage {
  return usePreferences().data?.homePage ?? DEFAULT_HOME_PAGE;
}

/** Choose the home page. The change shows at once; a refusal puts it back with a toast. */
export function useSaveHomePage() {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (page: HomePage) => api.updatePreferences({ homePage: page }),
    onMutate: async (page) => {
      await client.cancelQueries({ queryKey: preferencesKey });
      const before = client.getQueryData<Preferences>(preferencesKey);
      if (before) client.setQueryData<Preferences>(preferencesKey, { ...before, homePage: page });
      return { before };
    },
    onError: (error, _page, context) => {
      if (context?.before) client.setQueryData(preferencesKey, context.before);
      else void client.invalidateQueries({ queryKey: preferencesKey });
      toast.error(error);
    },
    onSuccess: (saved) => client.setQueryData(preferencesKey, saved),
  });
}

/** How often the background changes between her photos (Settings, "Background"); five minutes by default. */
export function useBackgroundInterval(): BackgroundInterval {
  return usePreferences().data?.backgroundInterval ?? DEFAULT_BACKGROUND_INTERVAL;
}

/** Choose how often the background changes. The change shows at once; a refusal puts it back with a toast. */
export function useSaveBackgroundInterval() {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (interval: BackgroundInterval) =>
      api.updatePreferences({ backgroundInterval: interval }),
    onMutate: async (interval) => {
      await client.cancelQueries({ queryKey: preferencesKey });
      const before = client.getQueryData<Preferences>(preferencesKey);
      if (before) {
        client.setQueryData<Preferences>(preferencesKey, {
          ...before,
          backgroundInterval: interval,
        });
      }
      return { before };
    },
    onError: (error, _interval, context) => {
      if (context?.before) client.setQueryData(preferencesKey, context.before);
      else void client.invalidateQueries({ queryKey: preferencesKey });
      toast.error(error);
    },
    onSuccess: (saved) => client.setQueryData(preferencesKey, saved),
  });
}
