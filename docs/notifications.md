# Notifications

Server side built 2026-11-28; the screen is in [features.md](features.md) (W). Routes in
[api.md](api.md) ("Notifications"); the agent tool `notifications` in [mcp.md](mcp.md). Push
notifications for app updates (a message on her phone or computer when a new version goes live) are a
separate thing, described in [push.md](push.md).

A notification is a short message left for her about something that was done in her account, such
as "Your KU clinic notes are ready". Whoever looks after the app, or an agent holding a write API key,
leaves it. She only reads, closes and clears. She cannot reply to one: for anything that needs her
answer, an agent uses a request.

In code: `notifications` table (migration `0960`), the `notifications` domain
(`apps/server/src/domains/notifications/`), and `Notification`, `CreateNotificationInput` and
`NotificationList` in `packages/schema/src/notifications.ts`.

## What one holds

- `title`: one line, 1 to 120 characters.
- `body`: plain text, line breaks kept, up to 2000 characters. May be empty.
- `link`: optional. A page of the app, a path that starts with one `/` such as `/library/nod_...` or
  `/doc/nod_...`. A web address, a `//` address, `/api/...`, `/login` and `/mcp` are refused.
- `from`: the name to show for who left it. For an agent it is the name of its API key (what she typed
  when she made the key). For a browser session it is the person's own name. The admin command takes
  `--from` (default "Alex").
- `createdAt` and `dismissedAt`.

Each person has her own list. Another person's notification behaves exactly like a missing one.

## The three states

| State | What it means | Where she sees it |
|---|---|---|
| New | Left, not closed yet (`dismissedAt` empty). | A card in the corner of the screen until she closes it, and the number on the notifications button. |
| Closed | She closed its card (`dismissedAt` set). | Gone from the corner; still in the list behind the notifications button. |
| Cleared | She removed it from the list with its X, or pressed "Clear" (`cleared_at` set). | Gone from the list too, and never sent again. |

**Closing by itself.** By default a card never closes by itself. In Settings, under Notifications, she can
pick a time ("Close a new one by itself": 5 s, 10 s, 30 s, 1 min, 5 min, or Never). With a time set, a
card closes that long after it appeared on her screen, exactly as if she had closed it: the notification
stays in the list. The choice is a preference on her account (`notificationTimeout`, whole seconds from 1
to 3600, or `null` for never, through `PATCH /api/me/preferences`), so it follows her to every device.

Clearing is a mark, never a delete: the row stays in the database with the time it was cleared (and, if
it was still new, the same time as its closing). Closing twice changes nothing; the first time stays.

The list (`GET /api/notifications`) returns the newest 100 she has not cleared, newest first, and
`unread`, the count of new ones among all she has not cleared (not only the 100 shown).

## Who can leave one, and how

Only the owner of the account can close or clear, and only through her signed-in browser session. An
API key, even a write key, cannot.

**An agent (MCP).** The `notifications` tool, action `leave`, with a write key. A read-only key is
refused with `read_only_key`. The tool's description tells agents to leave ONE notification when a piece
of work is finished (what was done, where it is, anything to check), never one per file or step.
Action `list` shows what is on her list.

```json
{"action":"leave","title":"Beta blocker study guide is ready","body":"12 blocks from lecture 7.\nPlease check the dose table.","link":"/doc/nod_..."}
```

**The HTTP route.** `POST /api/notifications` with a session or a write key (see api.md):

```sh
curl -X POST https://notes.example.org/api/notifications \
  -H "Authorization: Bearer $NOTES_KEY" -H "Content-Type: application/json" \
  -d '{"title":"Your KU clinic notes are ready","link":"/library/nod_..."}'
```

**The admin command.** For whoever looks after the app, on the machine that runs it. One user, or every
active user (disabled accounts are skipped):

```
admin notify (--user <username> | --all) --title "Title" [--body "Text"] [--link /path] [--from "Name"]
```

On the production stack, from the repo folder, through the same wrapper as the other admin commands
(see [deploy.md](deploy.md)):

```sh
scripts/admin.sh notify --user hannah --title "Your KU clinic notes are ready" \
  --body "I fixed the dose table in lecture 7. Please check the last row." \
  --link /library/nod_...
scripts/admin.sh notify --all --title "The app will restart tonight at 11" --from "Alex"
```

It prints how many users received it, for example `Left the notification for 1 user (hannah).` or
`Left the notification for 2 users.`. It refuses a missing or doubled target, an unknown username, an
empty title and a link that leaves the app, and writes nothing in those cases.

## Limits and rules

- Title 120, body 2000, link 500 characters.
- A request body over 16 KB is refused (`too_large`).
- Cross-origin POSTs are refused like every other change under `/api`.
- Leaving one adds nothing to the change feed or activity log: the notification itself is the record.
