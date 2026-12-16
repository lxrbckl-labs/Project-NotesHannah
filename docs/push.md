# Push notifications for updates

Built 2026-12-15. Not the same as [notifications.md](notifications.md): those are messages inside the app.
This is a message from her phone or computer itself, shown even when the app is closed.

## What it does

In Settings, under Notifications, she can turn on "Tell me when the app is updated". When a new version
of the app is published and the server starts on it, every browser that turned it on gets one message:

- title: "Notes was updated to 1.4.0" (the new version);
- text: that version's title from the changelog (`packages/schema/src/changelog.ts`), or "A new version
  of the app is ready. Open it to see what changed." when the version has no entry;
- tapping it brings the open app forward, or opens it.

The switch is for one device. Turning it on on her phone does not turn it on on her laptop.

What she sees in Settings, depending on the device:

| Situation | What the card says |
|---|---|
| The server has no keys (below) | Nothing: the switch is hidden. |
| The browser has no push notifications | That this browser cannot show them. The switch is greyed out. |
| iPhone or iPad, app open in Safari | To add the app to the Home Screen first (Share, then Add to Home Screen), open it from there and turn it on. |
| She blocked notifications for the site | That they must be allowed in the browser's settings for this site. |
| Otherwise | The switch, on or off. Turning it on asks the browser's permission first. |

**iPhone and iPad.** Apple allows push notifications only for a web app added to the Home Screen (iOS
16.4 and later). That is why the app now has a web app manifest (`apps/web/public/manifest.webmanifest`).
The Home Screen icon is the app's existing icon (`favicon.svg`); there is no separate picture for it.

## How it works

- Turning it on registers a small service worker (`apps/web/public/sw.js`), asks the browser to sign up
  with the server's public key, and posts the sign-up to `POST /api/push/subscribe`. The service worker
  only shows the message and opens the app; it keeps no copies of pages and does not touch requests.
- The server keeps one row per browser in `push_subscriptions` (migration `1010`).
- When the server starts, it compares its version with the last one it announced (`push_announced`).
  Newer: it records the new version, then sends to every row. The same or older: nothing. The very first
  start with keys only records the version and sends nothing.
- A browser the push service says is gone (answer 404 or 410) is forgotten. Any other failure is written
  to the server log (without the browser's address) and skipped; it never stops the server.
- Routes: [api.md](api.md) ("Push notifications for updates"). Only her signed-in browser can sign up or
  off; an API key cannot.

## Setting it up

Push is off until the server has a key pair. Make one once, on any machine with Node:

```sh
npx web-push generate-vapid-keys
```

It prints a public key and a private key. Put them in the server's environment:

| Variable | What |
|---|---|
| `VAPID_PUBLIC_KEY` | The public key. Browsers get it from `GET /api/push`. |
| `VAPID_PRIVATE_KEY` | The private key. A secret: keep it out of the repository, like the other secrets in the env file. |
| `VAPID_SUBJECT` | Optional. An https address that says who sends the messages. Defaults to `APP_ORIGIN`. Needed only when `APP_ORIGIN` is not https (local development). |

On the production stack they go in `deploy/.env` (the names are in `deploy/.env.example`), and
`deploy/docker-compose.yml` passes them to the app. For local development, the repo's `.env`.

Both keys or neither: one alone stops the server with a clear message. Keep the same pair for good. A new
pair makes every existing sign-up useless; she would have to turn the switch off and on again on each
device.

Nothing in the tests talks to a real push service: they use a fake sender.
