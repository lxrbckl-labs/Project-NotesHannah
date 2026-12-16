// The app's service worker (docs/push.md). It does two things only: show the "Notes was updated" message the
// server sends, and open the app when she taps it. It keeps no copies of pages and never answers requests,
// so the app always loads fresh from the server, exactly as without it. It is registered only when she
// turns on "Tell me when the app is updated" in Settings.

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    // Not the JSON the server sends: still show something, because a push must always show a notification.
  }
  const title = typeof data.title === "string" && data.title ? data.title : "Notes was updated";
  const body = typeof data.body === "string" ? data.body : "";
  const url = typeof data.url === "string" ? data.url : "/";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/favicon.svg",
      // A newer update notice replaces an older one still on screen.
      tag: "app-update",
      data: { url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Only pages of this app: an address on another site is replaced by the start page.
  let target = new URL("/", self.location.origin);
  try {
    const asked = new URL(event.notification.data?.url ?? "/", self.location.origin);
    if (asked.origin === self.location.origin) target = asked;
  } catch {
    // keep the start page
  }
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      // The app already open in a window: bring that one forward instead of opening another.
      const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (open && "focus" in open) return open.focus();
      return self.clients.openWindow(target.href);
    }),
  );
});
