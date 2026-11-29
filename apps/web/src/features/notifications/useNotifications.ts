import type { NotificationList } from "@notes/schema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useToast } from "../../components/ui/toast";
import { api } from "../../lib/api";

export const notificationsKey = ["notifications"] as const;

/** How often the app asks for new notifications while it is open. */
const EVERY_MS = 60_000;

/**
 * Her notifications (docs/notifications.md): what was left for her about work done in her account. New ones
 * show as cards in the corner until she closes them; all of them stay in the list behind the button until
 * she clears it.
 */
export function useNotifications() {
  const query = useQuery({
    queryKey: notificationsKey,
    queryFn: api.notifications,
    refetchInterval: EVERY_MS,
  });
  const items = query.data?.items ?? [];
  return {
    items,
    /** Not closed yet: the cards in the corner. Newest first. */
    fresh: items.filter((n) => n.dismissedAt === null),
    unread: query.data?.unread ?? 0,
    isLoading: query.isLoading,
    isError: query.isError,
  };
}

/**
 * Ask for new notifications the moment she comes back to the app (the window gets the focus, or its tab is
 * shown again), not only on the minute. Used once, by the shell's cards.
 */
export function useNotificationsOnReturn() {
  const client = useQueryClient();
  useEffect(() => {
    const ask = () => {
      if (document.visibilityState === "visible") {
        void client.invalidateQueries({ queryKey: notificationsKey });
      }
    };
    window.addEventListener("focus", ask);
    document.addEventListener("visibilitychange", ask);
    return () => {
      window.removeEventListener("focus", ask);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [client]);
}

/** Close one card. It leaves the corner at once and stays in the list. */
export function useDismissNotification() {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: api.dismissNotification,
    onMutate: async (id: string) => {
      await client.cancelQueries({ queryKey: notificationsKey });
      const before = client.getQueryData<NotificationList>(notificationsKey);
      if (before) {
        const now = new Date().toISOString();
        const wasNew = before.items.some((n) => n.id === id && n.dismissedAt === null);
        client.setQueryData<NotificationList>(notificationsKey, {
          items: before.items.map((n) =>
            n.id === id && n.dismissedAt === null ? { ...n, dismissedAt: now } : n,
          ),
          unread: Math.max(0, before.unread - (wasNew ? 1 : 0)),
        });
      }
      return { before };
    },
    onError: (error, _id, context) => {
      if (context?.before) client.setQueryData(notificationsKey, context.before);
      toast.error(error);
    },
    onSettled: () => client.invalidateQueries({ queryKey: notificationsKey }),
  });
}

/** Remove one from the list (and from the corner, if it was still new). */
export function useRemoveNotification() {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: api.removeNotification,
    onMutate: async (id: string) => {
      await client.cancelQueries({ queryKey: notificationsKey });
      const before = client.getQueryData<NotificationList>(notificationsKey);
      if (before) {
        const wasNew = before.items.some((n) => n.id === id && n.dismissedAt === null);
        client.setQueryData<NotificationList>(notificationsKey, {
          items: before.items.filter((n) => n.id !== id),
          unread: Math.max(0, before.unread - (wasNew ? 1 : 0)),
        });
      }
      return { before };
    },
    onError: (error, _id, context) => {
      if (context?.before) client.setQueryData(notificationsKey, context.before);
      toast.error(error);
    },
    onSettled: () => client.invalidateQueries({ queryKey: notificationsKey }),
  });
}

/** Clear the whole list, new ones included. */
export function useClearNotifications() {
  const client = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: api.clearNotifications,
    onMutate: async () => {
      await client.cancelQueries({ queryKey: notificationsKey });
      const before = client.getQueryData<NotificationList>(notificationsKey);
      client.setQueryData<NotificationList>(notificationsKey, { items: [], unread: 0 });
      return { before };
    },
    onError: (error, _input, context) => {
      if (context?.before) client.setQueryData(notificationsKey, context.before);
      toast.error(error);
    },
    onSettled: () => client.invalidateQueries({ queryKey: notificationsKey }),
  });
}
