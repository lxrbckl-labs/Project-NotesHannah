# Web API contract

The contract between `apps/web` and `apps/server` for stage 1. Types named here are
exported from `@notes/schema`. The MCP layer is a second front door onto the same
services and is documented separately when it is built.

## Conventions

- All routes are under `/api`. Bodies are JSON unless stated.
- **Errors:** a non-2xx response has the body `{ "error": ApiError }`. HTTP status by
  code: `unauthenticated` 401, `forbidden` and `read_only_key` 403, `not_found` 404,
  `invalid_input` 400, `conflict` 409, `rate_limited` 429 (with `retryAfter` and a
  `Retry-After` header), `too_large` 413, `storage_unavailable` 503, `internal` 500.
- **Browser sign-in:** a session cookie (`HttpOnly`, `SameSite=Strict`, `Secure` in
  production, 30-day sliding expiry). State-changing requests must carry an `Origin`
  header matching the app's origin, or they are refused with `forbidden`.
- **Agent sign-in:** `Authorization: Bearer <api key>`. A `read` key gets `read_only_key`
  on any state-changing route.
- **Isolation:** every object belongs to one user. Asking for another user's object
  returns `not_found`, never `forbidden`.
- **Lists** return `{ "items": [...], "nextCursor": string | null }` and accept `cursor`
  and `limit` query parameters.
- Timestamps are ISO 8601 UTC strings.

## Accounts

| Method and path | Body | Returns |
|---|---|---|
| `POST /api/auth/login` | `LoginInput` | `{ user: User }`, sets the cookie. Wrong username and wrong password give the same `unauthenticated` error. |
| `POST /api/auth/logout` | none | `204`, clears this session |
| `POST /api/auth/logout-all` | none | `204`, ends every session for the user |
| `GET /api/me` | | `{ user: User }` |
| `POST /api/me/password` | `ChangePasswordInput` | `204`; ends all other sessions |

### Preferences

Per-person settings that follow her to every device: one JSON document per account (table
`user_preferences`, migration `0900`), validated by `PreferencesPatch` in `packages/schema`. A
browser session only: an API key gets `403`, and a change needs the same `Origin` as every other
change. A later preference is a new optional field in the document, not a new table.

| Method and path | Body | Returns |
|---|---|---|
| `GET /api/me/preferences` | | `{ preferences: Preferences }`, every field present |
| `PATCH /api/me/preferences` | `PreferencesPatch` | `{ preferences: Preferences }`. Only the fields sent change. Unknown fields are refused. |

`tabOrder` is the order of the phone's bottom tabs: ids from `library`, `practice`, `search`,
`inbox`, `settings`. A write must list all five exactly once (a repeat, an unknown id or a missing
id is `invalid_input`); `null` or `[]` puts the default order back, and nothing is stored for it.
**Reading resolves the saved order against the tabs that exist now** and never rewrites it: saved
ids that are still tabs keep her order (first occurrence only), and any tab she has not placed, such
as one added to the app after she saved, goes at the end in default order. So the response always
lists all five.

`backgroundInterval` is how often the background changes between her photos: `open` (each time
she opens the app), `30s`, `1m`, `5m`, `15m` or `1h`. `5m` until she picks another, and the default is
never stored. Anything else is `invalid_input`.

### Background photos

Her own photos behind the pages (Settings, Background): table `background_photos`, migration `0920`
(which made the one picture she had in `user_backgrounds` her first photo and left that table as it
was). A browser session only, like the preferences; each photo is served to its owner only, and
another account's id is `404`. At most `BACKGROUND_MAX_PHOTOS` (50) per account, each at most
`BACKGROUND_MAX_BYTES` (8 MB) and a JPEG, PNG or WebP by its first bytes (the `Content-Type` header is
not trusted). How often they change is the preference `backgroundInterval` above.

| Method and path | Body | Returns |
|---|---|---|
| `GET /api/me/backgrounds` | | `{ photos: BackgroundPhoto[] }` (`{ id, createdAt }`), oldest first |
| `POST /api/me/backgrounds` | the picture's bytes | `201 { photo: BackgroundPhoto, photos: BackgroundPhoto[] }`. The 51st is `conflict` (409) and nothing is added; not a picture is `invalid_input`; too big is `too_large`. |
| `GET /api/me/backgrounds/:id` | | the picture, `Cache-Control: private, max-age=31536000, immutable` (an id is never reused and its bytes never change) |
| `DELETE /api/me/backgrounds/:id` | | `{ photos }` left; `404` when it is not hers or already gone |
| `DELETE /api/me/backgrounds` | | `{ photos: [] }`: all of hers gone, back to the dotted grid |

Sign-in is limited per account and per address, with delays that grow on repeated
failures. A limited attempt returns `rate_limited`.

## API keys

| Method and path | Body | Returns |
|---|---|---|
| `GET /api/keys` | | `{ items: ApiKey[] }` (revoked keys included, newest first) |
| `POST /api/keys` | `CreateApiKeyInput` | `CreatedApiKey` (the secret appears only here) |
| `DELETE /api/keys/:id` | | `204`; the key stops working at once |

These three routes accept a browser session only, never an API key.

## Library

| Method and path | Body or query | Returns |
|---|---|---|
| `GET /api/nodes` | `parentId` (omit for the root), `cursor`, `limit` | list of `NodeWithLinks`, in sibling order, trashed items excluded |
| `GET /api/nodes/:id` | | `{ node: NodeWithLinks }` |
| `POST /api/nodes` | `CreateNodeInput` | `{ node }`. Creating a course also creates its five sections. |
| `PATCH /api/nodes/:id` | `UpdateNodeInput` | `{ node }` |
| `POST /api/nodes/:id/move` | `MoveNodeInput` | `{ node }` |
| `POST /api/nodes/:id/duplicate` | none | `{ node }` (the copy, placed after the original) |
| `POST /api/nodes/:id/trash` | none | `{ node }` |
| `POST /api/nodes/:id/restore` | none | `{ node }` |
| `DELETE /api/nodes/:id` | none | `204`. Only allowed when the node is already in the trash, and only with a browser session. |
| `GET /api/trash` | `cursor`, `limit` | list of trashed `NodeWithLinks` (top-most trashed item of each subtree) |
| `GET /api/recents` | `limit` | list of recently opened or changed `NodeWithLinks` |
| `GET /api/favourites` | | list of `NodeWithLinks` |
| `GET /api/search` | `q`, `kinds`, `cursor`, `limit` | `{ items: SearchHit[], nextCursor }`: see [Search](#search) |

Rules the server enforces (and reports with `invalid_input` or `conflict`, a hint and a
valid example):

- A node may only be placed where `canContain(parentKind, childKind)` allows.
- Sections cannot be created, renamed, moved, duplicated or trashed on their own.
- Folders nest at most `MAX_FOLDER_DEPTH` deep below a section.
- A node cannot be moved into itself or its own descendants.
- Trashing a node trashes everything under it; restoring brings it all back. Restoring
  into a trashed parent is refused.

Trashing, restoring, deleting and duplicating a node carry through to what hangs off it:

- **Documents** of the node and of everything under it are hidden on trash (they answer
  `not_found`, drop out of search and read as trashed in the reverse lookup), come back
  with all their blocks and revisions on restore, are removed on permanent delete, and are
  deep-copied on duplicate (new document and block IDs, citations included).
- **Source files** filed under the node or anything under it go **back to the inbox,
  unfiled** (status `transcribed` or `converted` again): they are never trashed or deleted
  as a side effect, and their original, pages and transcripts are untouched. When the node
  came back from the trash they are filed there again, unless they were filed somewhere
  else in the meantime. After a permanent delete they simply stay in the inbox.

- **Questions** filed under the node or anything under it are hidden (they answer `not_found`,
  leave every list, session pool, notebook, due list, concept page and search) and return with
  their schedule and history on restore. Questions filed under a node that is deleted for good
  lose that home, and a question left with no home is deleted; **her attempts are never deleted**
  (they stay as history, and the notebook and weak areas ignore attempts on questions that are
  gone). Duplicating a node copies its questions (new IDs, a fresh schedule and no history).
- **Exams** of a course in the trash are hidden and return with it; an exam's coverage counts only
  material that is not in the trash, so trashing a covered lecture takes its questions out of the
  exam's progress until it is restored. Deleting a course for good deletes its exams; duplicating
  a course copies its exams onto the copy, covering the copied lectures.
- **Requests** on a trashed node, or on a document, block or question under it, are hidden until
  it is restored; when it is deleted for good they are closed (see Requests).

Source files going to the trash or coming back hide and show the requests on them; deleting one
for good closes the open requests on it and notes the concepts that cited it in the change
feed (`concept.unsourced` (a source file was deleted for good); citations keep their quote).

All of this happens in the same transaction as the library change.

## Files, pages and inbox

All routes need a sign-in (session or key) except `PUT /api/uploads/:token` and a signed
`GET /api/pages/:id/image`. Routes that change anything need a session or a **write** key
(`read_only_key` otherwise). Everything is scoped to the caller: another user's file or page
is `not_found`.

### Uploading

| Method and path | Body or query | Returns |
|---|---|---|
| `POST /api/uploads` | multipart form: field `file` (exactly one), optional field or query `nodeId` | `201 { file: SourceFile }` |
| `POST /api/uploads/tickets` | `RequestUploadsInput` | `201 { items: UploadTicket[] }`, one per file, in order |
| `PUT /api/uploads/:token` | the raw bytes | `201 { file: SourceFile }` |

- The body is streamed to `tmp/` on the data volume and never held in memory. The size cap
  (`UPLOAD_LIMITS.maxBytes`, or the ticket's declared size) is enforced while streaming;
  past it the upload is aborted with `too_large` and nothing is left behind. A declared
  `Content-Length` over the cap is refused before any byte is read.
- The type is read from the content, never from the name or `Content-Type`. Magic bytes give
  `pdf`, `jpeg`, `png`, `heic`, `webp`, `gif`, `tiff` (classic, either byte order), `avif` and
  `bmp` (the header must have a real DIB size). A ZIP is looked into: `[Content_Types].xml`
  declaring a presentation (`pptx`, which also covers slide shows, templates and macro-enabled
  files) or a Word document (`docx`, covering templates and macro-enabled files), or an
  OpenDocument `mimetype` entry (`odp`, `odt`). An old binary Office file (OLE) is told apart by
  the streams in its directory: `PowerPoint Document` is `ppt`, `WordDocument` is `doc`.
  Anything else is `unsupported_type` (415) whatever the name says, with a `hint` listing what
  can be sent. That includes SVG (it can carry scripts), spreadsheets, a password-protected
  Office file (the message says to remove the password) and a zip that is none of the above.
  The stored `type` is one of `pdf pptx ppt docx doc odp odt jpeg png heic webp gif tiff avif bmp`
  (`FileType` in `@notes/schema`). Macro-enabled Word and PowerPoint files are accepted the way
  `.pptm` always was: they are stored as `docx`/`pptx`, macros are never run, and the file's
  `conversionNotes` carry a line saying so. The original is stored at `originals/<userId>/<sha256>`; identical
  content from the same user is stored once, and each upload still gets its own
  `SourceFile`.
- `originalName` is display text only: control characters, bidi marks and `/ \ : * ? " < > |`
  are replaced, leading dots dropped, length capped at 200 characters. It is never used in a
  path.
- A new file has status `converting` and a job in the queue (`uploaded` only if the queue
  file could not be written; `POST /api/files/:id/retry` queues it).
- `nodeId` files it under a lecture, a folder, or a course's Sources section once the work
  is done (see the state machine). Another user's node is `not_found`; a trashed node, a
  term, course, document or any other section is `invalid_input`.
- **Agent upload links (B2).** `POST /api/uploads/tickets` (needs write) returns tickets
  whose `url` is `${APP_ORIGIN}/api/uploads/<token>`. The token is the whole credential for
  `PUT`: no cookie, key or Origin is needed or read. A ticket works **once** (it is spent when
  the PUT starts; a failed upload does not make it reusable), for
  `UPLOAD_LIMITS.linkTtlSeconds` (10 minutes), up to the declared `bytes`. A spent or
  expired link is `conflict`; an unknown token is `not_found`. Only a hash of the token is
  stored. The file is recorded as uploaded by the actor that requested the ticket.

### Files and the inbox

| Method and path | Body or query | Returns |
|---|---|---|
| `GET /api/files` | `status`, `nodeId`, `inbox=true`, `trashed=true`, `cursor`, `limit` | list of `SourceFile`, newest first |
| `GET /api/files/:id` | | `{ file: SourceFile }` |
| `PATCH /api/files/:id` | `{ originalName }` | `{ file }`; changes the display name only (cleaned like an upload name); refused for a trashed file |
| `POST /api/files/:id/retry` | none | `{ file }` (status `failed` or `uploaded` only) |
| `POST /api/files/:id/file` | `{ nodeId: NodeId | null, force?, reason? }` | `{ file }`; `null` takes it back to the inbox. An agent key is refused (`invalid_input`, naming the page numbers) while any page has no transcript, unless `force: true` with a `reason` (3 to 200 characters, recorded in the activity summary); a browser session is never refused |
| `POST /api/files/:id/claim` | none | `{ file }` |
| `POST /api/files/:id/release` | none | `{ file }` |
| `POST /api/files/:id/trash` | none | `{ file }` |
| `POST /api/files/:id/restore` | none | `{ file }` |
| `DELETE /api/files/:id` | none | `204`; browser session only, and only from the trash |
| `GET /api/files/:id/original` | `download=true` | the original bytes, byte for byte (see below) |
| `GET /api/files/:id/pages` | | `{ items: Page[] }` in page order |
| `GET /api/converter/status` | | `{ converter: ConverterStatus }` |

**Originals** are sent with the stored content type for the file's `type`, `X-Content-Type-Options:
nosniff`, `ETag` (the content hash) and range support, and need the owner's session or key
(another user's file is `not_found`). Only a PDF, JPEG or PNG can be shown inline (and only without
`download=true`); every other type, such as Word, OpenDocument, TIFF, GIF or WebP, is always
`Content-Disposition: attachment`, so an uploaded file never runs in the app's origin. The web
app's "Download original" always asks for `download=true`.

`SourceFile.conversionNotes` is a list of plain sentences about the file as a whole, taken from the
converter's warnings that have no page number: an animated image kept to its first frame, macros
that were not run. It is empty for most files and is replaced each time the file is converted.

`inbox=true` means not yet filed: live files whose status is not `filed` (so it includes
failed ones and ones still being transcribed). `trashed=true` lists the trash instead of
live files. Files in the trash refuse every change except `restore` and permanent delete.

**State machine** (`FileStatus`). Enforced in the server; there is no way to set a status
directly.

```
uploaded -> converting -> converted -> transcribed -> filed
               |   ^                       ^            |
               v   | retry                 +- unfiled --+
             failed
```
- `uploaded -> converting`: when the job file is written (at upload, or by `retry`).
- `converting -> converted`: the converter's result passed validation; pages are recorded.
- `converting -> failed`: converter failure (`errorCode` is the converter's code), an
  unusable result or a timeout (`conversion_failed`). `errorMessage` says why.
- `failed | uploaded -> converting`: `retry`. Any other status is `conflict`.
- `converted -> transcribed`: saving a transcript when every page of the file now has one.
  `transcribed -> filed` when it has a `nodeId`; `filed -> transcribed` when the node is
  taken off (`file` with `null`) or the library node is permanently deleted.
- The last three are derived: after every transcript save and every `file` call the status of
  a converted file is recomputed from the facts, so a file filed under a node before it is
  transcribed stays `converted` and becomes `filed` when its last page is transcribed.
  `file` works in any status (the node is recorded), but only the three states above
  move with it.
- `claim` needs a converted-or-later file (`conflict` otherwise).

**Claims.** A claim records the caller's actor in `claimedBy`/`claimedAt` and lasts 30
minutes unless the same actor claims again; after that the file reads as unclaimed, so a
crashed agent never blocks it. A live claim by someone else makes `claim` a `conflict`
(the hint says when it ends), blocks that other **agent's** transcript saves and restores,
and blocks its `release`. The signed-in user is never blocked and can release any claim.

**Permanent delete** removes the record, pages, transcripts and page images, and removes
`originals/<userId>/<sha256>` only when no other `SourceFile` of that user has the same
hash.

`ConverterStatus` is `{ state: "online" | "stale" | "offline", lastSeenAt, ageSeconds,
queued, processing, heartbeat }`: from `queue/heartbeat` (online within 30 seconds, stale
within 5 minutes, offline after that or when missing); `queued` and `processing` count job
files; `heartbeat` carries the file's own flat fields.

### Conversion hand-off

The server writes `queue/pending/<jobId>.json` (`{ jobId, userId, fileId, sha256,
createdAt, attempt }`, temp name then rename; `attempt` counts earlier jobs for the file)
after the original is stored. The converter's `done`/`failed` result files are polled about
every 1.5 seconds. A result is checked against the job the server issued: the job must still
be waiting or running; ids, the file's type, the page count, indexes and the page and
thumbnail images on disk must agree; sizes and dimensions must be sane. Anything else fails
the file with `conversion_failed`. Result files are deleted after handling; files with other
names, and results for unknown or finished jobs, are ignored (and the latter deleted). A job
not picked up within 15 minutes, or not finished within 45 minutes of pickup, fails the file
with `conversion_failed` and is withdrawn from the queue.

### Pages, images and transcripts

| Method and path | Body or query | Returns |
|---|---|---|
| `GET /api/pages/:id` | | `{ page: Page }` |
| `GET /api/pages/:id/image` | `size=page` (default) or `thumb`; or `exp` and `sig` | the WebP image |
| `GET /api/pages/:id/image-url` | `size` | `{ url, expiresAt }` |
| `GET /api/pages/:id/transcript` | | `{ transcript: Transcript | null }` (current revision) |
| `PUT /api/pages/:id/transcript` | `{ text, flags? }` (a matching `pageId` is allowed) | `201 { transcript }`, a new revision |
| `POST /api/pages/:id/transcript/review` | `{ reviewed?: boolean }` (default true) | `{ transcript }`; browser session only |
| `GET /api/pages/:id/transcript/revisions` | `cursor`, `limit` | list of `Transcript`, newest first |
| `POST /api/pages/:id/transcript/revisions/:revision/restore` | none | `201 { transcript }` |

- Every save creates a new revision (1, 2, 3 ...) authored by the caller's actor, starting
  `unverified`; earlier revisions are kept. Each flag's `quote` must occur in `text` exactly;
  otherwise `invalid_input` lists the quotes not found and shows an example. An empty text
  is allowed.
- `restore` copies the chosen revision's text and flags into a **new** revision (history is
  never rewritten); restoring the current one is `conflict`.
- Only the signed-in user can mark a transcript `reviewed` (or take it back). It applies to
  the current revision; saving again makes the new revision `unverified`.
- Page images and originals are sent with the right `Content-Type`, a
  `Content-Disposition` built from the cleaned name (ASCII fallback plus `filename*`), `Cache-Control:
  private, max-age=3600, must-revalidate`, a strong `ETag` (the SHA-256 for originals) with
  `If-None-Match` giving `304`, and `X-Content-Type-Options: nosniff`. Originals support one
  `Range` (`206`, `Accept-Ranges: bytes`; unsatisfiable is `416`). PDFs and images are
  `inline`, presentations `attachment`.
- **Signed image links.** `image-url` returns an absolute URL (`${APP_ORIGIN}`) carrying
  `exp` (Unix seconds, five minutes ahead) and `sig`, an HMAC-SHA-256 over the page id, size
  and expiry. The same `/image` route then needs no other credential, so an agent's shell can
  `curl` the page. A wrong or expired signature is `forbidden`.

`TranscriptHit` (what the files service returns to the unified search) is
`{ kind: "transcript", pageId, pageIndex, fileId, fileName, nodeId, transcriptId, snippet }`.
It covers the current revision of each page of live files; [Search](#search) turns it into a
`page` hit.

## Search

`GET /api/search?q=beta&kinds=node,page&limit=20` finds things in seven places at once and
returns `{ items: SearchHit[], nextCursor }` (`SearchHit` is in `@notes/schema`):

| `kind` | Matches | Fields |
|---|---|---|
| `node` | the **name** of a library item (sections excluded) | `node: NodeWithLinks`, `snippet` |
| `page` | the **current transcript** of a page of a live file | `pageId`, `pageIndex` (1-based), `fileId`, `fileName`, `nodeId` (null while in the inbox), `transcriptId`, `snippet` |
| `block` | the **text of a block** of a live document | `documentId`, `nodeId`, `documentTitle`, `blockId`, `blockType`, `snippet` |
| `question` | the **prompt text** of a practice question she can see | `questionId`, `questionType`, `nodeId` (where she finds it), `snippet` |
| `concept` | a concept's **name, alias, generic or brand name** | `conceptId`, `name`, `conceptType`, `genericName`, `snippet` (the name, or the brand, generic or alias that matched instead: "Brand name: Lopressor") |
| `reference` | the **title, note or address** of one of her saved references | `referenceId`, `title`, `url`, `referenceKind`, `source`, `snippet` |
| `margin_note` | the **text or quote** of one of her side notes on a live document | `noteId`, `documentId`, `nodeId`, `documentTitle`, `blockId`, `resolved`, `detached`, `snippet` (the note's first words) |

- `kinds` is a comma-separated subset of `node,concept,reference,margin_note,block,question,page`; leave it
  out for all seven. An
  unknown or empty list is `invalid_input`. `limit` is 1 to 100 (default 50).
- **Words** are matched as prefixes, all of them, case and accents ignored.
- **Ranking.** Each kind is ranked by the full-text engine on its own; the lists are merged by
  reciprocal rank: a hit at position `r` of its kind scores `weight / (3 + r)`, with weights
  node 1.5, concept 1.3, reference 1.2, margin_note 1.1, block 1, question 0.95, page 0.9. So the best
  name match comes first,
  then the best concept, block, question and page in that order, then the next name matches,
  and so on; a name outranks a concept (a thing she studies, found by name), which outranks
  curated study material, which outranks a raw transcript page. Within a kind the engine's
  order stands (concepts: exact name, then name prefix, then alias). References and side notes are
  matched by every word as a substring (not a prefix); references put title matches first, side notes
  put open ones first, then the newest.
- **One cursor.** `nextCursor` is opaque and covers all kinds; pass it back unchanged with the
  same `q` and `kinds`. Pages never repeat or skip a hit while nothing changes.
- **Trash.** Trashed library items, documents in the trash (including those under a trashed
  node), questions in the trash or filed only under trashed nodes, and pages of files in the
  trash are not found, and are found again after a restore; so are side notes on a document in
  the trash. Concepts and saved references are not part of the library tree and are always found.
  A file taken back to the inbox because its place was trashed is still found, with
  `nodeId: null`.
- Everything is scoped to the caller.

## Documents

A document is the body of a library node of kind `document` or `lecture`: one document per
node, an ordered list of typed blocks (see [blocks.md](blocks.md)). Bodies are the writer
operations of `@notes/schema` (`WRITER_OPERATIONS`); the document ID in the URL fills in
`documentId`, and a body that names a different one is refused. Types are `Document`,
`Block`, `Revision` and `RevisionSummary`.

| Method and path | Body or query | Returns |
|---|---|---|
| `POST /api/documents` | `create_document`: `kind`, `title`, `blocks?`, exactly one of `nodeId` or `parentId` | `201` `{ documentId, nodeId, revision: 1, blockIds }` |
| `POST /api/documents/batch` | `{ operations: [{ operation, input }] }`, 1 to 50, each with `documentId` inside `input` | `{ results }`, one per operation, tagged with `operation`. All or none. |
| `GET /api/documents/:id` | | light: `{ document, blocks: BlockPreview[], unverifiedCount }`. Block previews carry `id`, `type`, `preview` (first 120 characters), `origin`, `review`, `generalKnowledge`, `citationCount`, `flagCount`, `lastEditedBy`, `lastEditedAt`. |
| `GET /api/nodes/:nodeId/document` | | the same light view, found through the library node |
| `GET /api/documents/:id/content` | `from` (0-based index, default 0), `limit` (default 200, at most 1000) | `{ document, blocks: Block[], from, total }` |
| `GET /api/documents/:id/blocks/:blockId` | | `{ block }` |
| `POST /api/documents/:id/blocks` | `insert_blocks`: `blocks`, `position` (default `"end"`), `expectedRevision?` | `201` `{ documentId, revision, blockIds }` |
| `PATCH /api/documents/:id/blocks/:blockId` | `update_block`: `{ patch, requestId?, expectedRevision? }` or `{ block, ... }`. `mode` is inferred (`block` present means replace). | `{ documentId, revision, block }` |
| `POST /api/documents/:id/blocks/move` | `move_blocks`: `blockIds`, `position`, `toDocumentId?`, `expectedRevision?` | `{ documentId, revision, blockIds, toDocumentId?, toRevision? }` |
| `POST /api/documents/:id/blocks/delete` | `delete_blocks`: `blockIds`, `requestId?`, `expectedRevision?` | `{ documentId, revision, removed }` |
| `POST /api/documents/:id/regenerate` | `replace_generated`: `blocks`, `scope?`, `requestId?`, `expectedRevision?` | `{ documentId, revision, written, removed, skipped: [{ blockId, type, reason }] }` |
| `GET /api/documents/:id/revisions` | `cursor`, `limit` | list of `RevisionSummary`, newest first |
| `GET /api/documents/:id/revisions/:number` | | `{ revision }` with its full snapshot |
| `POST /api/documents/:id/revisions/:number/restore` | `{ expectedRevision? }` (optional body) | `{ documentId, revision, restoredFrom, blockCount }` |
| `POST /api/documents/:id/review` | `{ status: "reviewed" \| "unverified", blockIds?, expectedRevision? }`; leave out `blockIds` for the whole document | `{ documentId, revision, changed }`. **Browser session only.** |
| `GET /api/documents/:id/references` | | `{ documentId, revision, items }`: the references list (K7) |
| `GET /api/pages/:pageId/citations` | `cursor`, `limit` | what cites this page (K5): `{ fileId, pageId, items: CitationBacklink[], nextCursor }` |
| `GET /api/files/:fileId/citations` | `cursor`, `limit` | the same for any page of a file |

Reads need any signed-in caller; every changing route needs a write key or a session
(`read_only_key` otherwise). Another user's document, block, page or file is `not_found`.
A document whose library node is in the trash is `not_found` too, and returns on restore.

### How writes behave

- **Provenance.** The server stamps every block from the caller. An agent key gives
  `origin: "agent"` and `review: "unverified"`; her session gives `origin: "user"` and
  `reviewed`. Editing makes a block hers; an agent rewriting it at her request makes it the
  agent's and unverified again.
- **Citation rule.** An agent block of a type that must cite needs a citation on the block or
  one of its fields, or `generalKnowledge: true`. The refusal is `invalid_input` whose
  `message` starts with the JSON path (`$.blocks[1].citations: This paragraph has no
  citation. ...`) and whose `example` is a valid block of that type. New citations an agent
  writes are also checked against her library: the page must exist, must not be trashed, and
  the quote must occur character for character in its current transcript.
- **Edit protection.** An agent may not replace, patch or delete a block she wrote, edited or
  reviewed unless the call carries a `requestId` that the requests domain verifies: the request
  must be in progress, its claim not run out, claimed by **the calling API key**, and about this
  document or this very block (a request on one block never covers another block; requests on a
  node, source, question or the library cover nothing). Anything else is `forbidden` with a
  message that says what a request must be, naming the blocks it did not cover; the hint says to
  pass `requestId`, and nothing is written. A delete naming several blocks is refused
  whole. Regeneration instead keeps those blocks and reports them in `skipped` with reason
  `user_edited` or `reviewed`; with a `requestId` it replaces the protected blocks the request
  covers and keeps (and reports) the others, and it is refused when it covers none of them. Moving a block is allowed. An agent restoring a revision is
  refused when it would change or remove one of her blocks.
- **Concurrency.** Per document: every write may carry `expectedRevision`. A stale one is
  `409 conflict` with the current revision in the message and `example: { expectedRevision }`;
  re-read, check the change still makes sense, and resend. Left out, the write applies to
  whatever is there (the protection rules still hold). Always send it with a review, so she
  never verifies content that changed after she looked.
- **Batches.** Operations run in order inside one transaction. A document touched by a batch
  gets exactly one new revision, and each `expectedRevision` inside is checked against the
  revision the batch started from. A validation error names the operation:
  `$.operations[1].input.blocks[0].citations`.
- **Revisions.** Every write that changes something appends a full snapshot and bumps
  `revision` by one; a write that changes nothing does not. Restoring appends a new revision
  (`restoredFrom` set) and never edits an earlier one; the state it replaces is already the
  previous snapshot. Per document the newest 200 snapshots are kept, plus revision 1; older
  ones are pruned, and asking for one answers `not_found` and says which are kept.
- **Validation errors.** `invalid_input` with `message` `"<path>: <what is wrong>"` (or
  `"N problems. First, at <path>: ..."`), `hint` listing every problem, and `example` a
  minimal valid block (or operation body) for the first one.

### References

`items` are `Reference` (`number`, `citation`, `uses`) plus: `status` (`available`,
`source_trashed`, `source_deleted`), `unavailable` (true unless available), `fileName`,
`pageIndex`, `quoteStillPresent` (null when unknown) and `currentTranscriptRevision`. Status
is computed on every read; nothing in a block is rewritten when a source is trashed.

`quoteStillPresent` is true when the quote occurs, whitespace-normalised (runs of spaces and
line breaks count as one space), in the page's **current transcript**, its **native text** (the
text layer of a PDF or slide) or its **speaker notes**; so slide text can be cited before the
page is transcribed. It is false when the page has such text and the quote is in none of it,
and null while the page has no text at all. A page that does not belong to the cited file, or
to the caller, does not exist (`source_deleted`). A new citation by an agent is refused when
the page is missing or trashed or the quote is `false`; a `null` is let through.

The reverse lookups (`GET /api/pages/:pageId/citations`, `GET /api/files/:fileId/citations`)
answer `not_found` for a page or file that is not the caller's or was deleted.

## Activity and changes

| Method and path | Query | Returns |
|---|---|---|
| `GET /api/changes` | `cursor` (omit to start from the beginning), `limit` (default 100, at most 500) | `{ items: ChangeEntry[], nextCursor, hasMore }`, oldest first |
| `GET /api/activity` | `keyId`, `action`, `objectId`, `since`, `until` (ISO times), `cursor`, `limit` (default 50) | `{ items: ActivityEntry[], nextCursor }`, newest first |

**Change feed (H9).** An entry is `{ seq, at, action, objectType, objectIds, documentId,
nodeId, revision, actor, requestId, summary }`. Action names follow one scheme,
`<area>.<past-tense verb>`, and the activity log uses the very same code for the same event
(migration `0620_activity_names.sql` rewrote older rows). Actions:

- documents: `document.created`, `document.restored` (a revision was restored),
  `document.trashed`, `document.untrashed`, `document.deleted`; a commit made by one kind of
  operation is named after it, `block.inserted`, `block.edited`, `block.moved`, `block.deleted`,
  `block.regenerated`, `block.reviewed`, and a commit of several kinds is `document.edited`;
- library (`objectType: "node"`): `library.created`, `library.updated`, `library.moved`,
  `library.duplicated`, `library.trashed`, `library.restored`, `library.deleted`; `objectIds` are the node
  (for a delete, everything deleted with it), `nodeId` is the node;
- files (`objectType: "file"`, or `"page"` with `objectIds: [fileId, pageId]`): `file.uploaded`,
  `file.converted` and `file.failed` (the actor is whoever uploaded the file), `file.retried`,
  `file.renamed`, `file.filed`, `file.unfiled` (also when its place went to the trash or was deleted),
  `file.claimed`, `file.released`, `file.trashed`, `file.restored`, `file.deleted`;
  `transcript.saved`, `transcript.restored`, `transcript.reviewed`;
- practice (`objectType: "question"`): `question.authored` (one entry per call, `objectIds` all the
  questions), `question.updated`, `question.trashed`, `question.restored`, `question.deleted`;
- exams (`objectType: "exam"`): `exam.created`, `exam.updated`, `exam.deleted`;
- concepts (`objectType: "concept"`): `concept.upserted` (one entry for a whole bulk call, with
  the counts in the summary), `concept.created`, `concept.updated`, `concept.related`,
  `concept.merged`, `concept.deleted`, `concept.unsourced` (a source file was deleted for good);
- requests (`objectType: "request"`, `requestId` set): `request.created`, `request.edited`,
  `request.cancelled`, `request.reopened`, `request.claimed`, `request.released`,
  `request.completed`, `request.declined`. A document change made by an agent through a request
  carries that `requestId` too.

All of them land in the same feed, in commit order, for the user whose data it is.

The cursor is the last
`seq` seen; `nextCursor` never moves backwards and is returned even when `items` is empty, so
a poller simply stores it and sends it next time. `seq` strictly increases in commit order
(one sequence shared by all users, so one user's numbers have gaps). Entries are written in
the same transaction as the change, so a failed write leaves none. A batch writes one entry
per document touched.

**Activity log (H10).** One entry per thing an agent did, never for her own work:
`{ id, at, keyId, keyLabel, action, summary, links }`. `action` is the change feed's
code for the same event (`block.inserted`, `block.regenerated`, `document.edited`,
`library.created`, `file.uploaded`, `transcript.saved`, `request.claimed`, ...); `summary` is plain words such as `Beta blockers:
Regenerated: wrote 3 blocks, removed 5, left 2 of hers alone`, `Created lecture 07 · Beta
blockers`, `Uploaded beta-blockers.pptx`, `Transcribed page 3 of beta-blockers.pptx` or
`Filed beta-blockers.pptx under lecture 07 · Beta blockers`; `links` point at the document
(with its library `nodeId`), up to 15 of the blocks and the request when one was named, or at
the `node`, `file` and `page`. `objectId` filters on any of those IDs. Conversion results
(done by the converter, not an agent) and the knock-on effects of trashing a node are in the
change feed only.

Questions, exams, concepts and requests log the same way (the change feed's codes as `action`):
`Wrote 4 practice questions (2 multiple choice, 1 fill-in-the-blank, 1 flashcard) for lecture
07 · Beta blockers`, `Updated the concept map: 3 concepts added, 0 updated, 1 relation added, 0
updated` (one entry per bulk call), `Added the exam "Exam 2" on 2026-12-14 for course Pharmacology
II, covering 1 item`, `Claimed a wrong request on "Beta blockers"`, `Answered a wrong request on
"Beta blockers": <the reply>`, `Declined an expand request on "Beta blockers": <the reason>`.
(`insert_blocks`, `replace_generated`, ...) or `batch`; `summary` is plain words such as
`Beta blockers: Regenerated: wrote 3 blocks, removed 5, left 2 of hers alone`; `links` point at
the document (with its library `nodeId`), up to 15 of the blocks, and the request when one
was named. `objectId` filters on any of those IDs.

## Practice

Questions, practice sessions, the missed-questions notebook, weak areas and the review
schedule. Code: `apps/server/src/domains/practice/`; the question schemas, grading and
scheduling are the pure functions of `packages/schema/src/practice/` (see
[practice.md](practice.md)). Types are `practice.Question`, `practice.QuestionInput`,
`practice.Answer`, `practice.GradeResult`. Reads need any signed-in caller; changing routes
need a session or a **write** key (`read_only_key` otherwise); the routes marked *session*
need her browser session (an agent key gets `forbidden`). Everything is scoped to the caller:
another user's question, session or exam is `not_found`.

### Questions

| Method and path | Body or query | Returns |
|---|---|---|
| `POST /api/practice/questions` | `{ nodeIds, questions, partial? }`: 1 to 10 nodes, 1 to 100 questions as `QuestionInput` | `201` (`200` when nothing was stored) `{ stored, created: QuestionSummary[], problems }` |
| `POST /api/practice/questions/validate` | `{ questions }` | `{ valid, problems }`; checks only, stores nothing |
| `GET /api/practice/questions` | `nodeId` (and everything below it), `type`, `tag`, `conceptId`, `difficulty`, `review`, `examId`, `author` (`agent` or `user`), `trashed=true` (the trash instead), `full=true` (content with each item), `cursor`, `limit` | `{ items: QuestionSummary[] \| QuestionDetail[], nextCursor }`, in creation order |
| `GET /api/practice/questions/:id` | | `{ question: QuestionDetail }`: the stored `question`, its `nodeIds`, `examIds`, `stats`, and its `card` |
| `PATCH /api/practice/questions/:id` | `{ question?, nodeIds? }`: the whole new content (same type), and/or where it lives | `{ question: QuestionDetail }` |
| `POST /api/practice/questions/:id/trash` / `restore` | none | `{ question: QuestionSummary }` |
| `DELETE /api/practice/questions/:id` | none | `204`. *Session.* Only from the trash. Her attempts stay as history. |
| `POST /api/practice/questions/:id/review` | `{ status: "reviewed" \| "unverified" }` | `{ question, changed }`. *Session.* |
| `POST /api/practice/questions/review` | `{ questionIds (1 to 200), status }` | `{ changed, items }`. *Session.* |
| `POST /api/practice/questions/:id/schedule` | `{ enabled }` | `{ question }`; puts any question type on the review schedule (flashcards always are) |
| `GET /api/practice/questions/:id/attempts` | `cursor`, `limit` | list of her answers to it, newest first |
| `GET /api/practice/citations/pages/:pageId`, `/files/:fileId` | `cursor`, `limit` | questions that cite a page (K5): `{ pageId, fileId, items: CitationBacklink[], nextCursor }` |

`QuestionSummary` is `{ id, type, text, difficulty, tags, conceptIds, nodeIds, review, author,
generalKnowledge, citationCount, scheduled, createdAt, updatedAt, trashedAt }`.

- **Filing.** Every question lives under one or more library nodes: a lecture, a folder, a
  document, or the Practice section itself. Another user's node is `not_found`; a trashed node
  or any other kind of node is `invalid_input`. Listing by `nodeId` includes everything below
  it, so a course lists all its questions.
- **Authoring.** Each question is checked with `validateQuestionInput`. A batch is **atomic**:
  if any question has a problem the whole call is `invalid_input`, nothing is stored, `message`
  says how many failed and the first problem, `hint` lists every problem as
  `questions[3] $.options[1].text: ...`, and `example` is a valid question of the first one's
  type. With `"partial": true` the valid questions are stored and `problems` is
  `[{ index, problems: [{ path, message, example }] }]` for the rest.
  `POST .../validate` returns the same structure without storing anything.
- **Citation rule.** Every question, from an agent or from her, needs at least one citation
  or `generalKnowledge: true` (never both). Citations are checked against her library like
  document citations: the page must be hers and not trashed, and the quote must occur
  character for character in the page's current transcript (`$.sources[0].quote` otherwise).
- **Provenance.** The server stamps `author` from the caller. An agent's questions start
  `unverified`; hers are `reviewed`. Only her session marks questions reviewed. An agent may
  not rewrite a question she reviewed or wrote (`forbidden`; moving it between nodes is
  allowed). A rewrite by an agent makes the question the agent's and unverified again.
- **Trash.** A question is hidden when it is trashed, or when every node it lives under is in
  the trash; restoring brings it back with its history and schedule.

### Sessions

A session belongs to her. An agent can read sessions and results (G8) but cannot start one or
answer. The server stores the question order, every variant seed (the numbers of a
calculation) and every shuffle seed (option order), so a session is reproducible, and a
session started on a phone continues on another device with the same questions, numbers and
order.

| Method and path | Body or query | Returns |
|---|---|---|
| `POST /api/practice/sessions` | `{ scope, formats?, length? (default 10, at most 100), seed? }`. *Session.* | `201 { session: SessionView, next: PresentedQuestion \| null }` |
| `GET /api/practice/sessions` | `status`, `cursor`, `limit` | list of `SessionView` (with `correct`), newest first |
| `GET /api/practice/sessions/:id` | | `{ session }` |
| `GET /api/practice/sessions/:id/next` | | `{ session, next }`: the first unanswered question, without its answer key; `null` when none is left |
| `GET /api/practice/sessions/:id/items/:position` | | one position: unanswered `{ answered: false, question }`, or answered with her `attempt`, the `reveal` and the citations |
| `POST /api/practice/sessions/:id/answer` | `{ position?, answer, timeTakenMs? }`. *Session.* | `AnswerOutcome` |
| `POST /api/practice/sessions/:id/reveal` | `{ position }`. *Session.* | `{ position, reveal }`: the key of a question she marks herself (flashcard, free response, and those parts of a case) |
| `POST /api/practice/sessions/:id/finish` | none. *Session.* | `SessionResults`; finishing twice is fine |
| `POST /api/practice/sessions/:id/skip` | `{ position }`. Sets a question aside; it comes back after the questions not yet seen, and answering it clears the mark. Kept on the server, so a session resumes the same on another device. *Session.* | `{ session }` (each item carries `skipped`) |
| `POST /api/practice/sessions/:id/abandon` | none. *Session.* | `{ session }` |
| `GET /api/practice/sessions/:id/results` | | `SessionResults` |

`scope` is one of `{ kind: "nodes", nodeIds }` (each and everything below it),
`{ kind: "concepts", conceptIds }`, `{ kind: "exam", examId }`, `{ kind: "missed", examId?,
nodeIds? }` (the notebook), `{ kind: "due", examId?, nodeIds? }` (flashcards and scheduled
questions due now, most overdue first, then new cards) or `{ kind: "all" }`. `formats` limits
the question types (all by default). Questions are chosen by the shared `buildSession`:
questions whose last three answers were correct are set aside while others remain, each type's
share follows how many of its questions are left, weak questions more likely, shuffled (features.md
G14). A small pool gives a shorter
session (`shortfall` says by how much); an empty one is `invalid_input` with a hint saying why.

- **No answer leaks.** `PresentedQuestion` is `{ position, total, questionId, type, view,
  selfGraded }`. `view` is written field by field for each type (never the question minus a few
  keys): multiple choice and select-all show option ids and texts in this session's order;
  matching shows the left items and the right-hand column (always shuffled); fill-in shows the
  text and the number of blanks; a calculation shows the prompt with her variant's numbers
  filled in and `needsUnit`; a flashcard its front; free response its prompt; a case its
  vignette and the views of its parts. Correct flags, rationales, accepted answers,
  expressions, variables, units, rubrics, model answers, backs and explanations are absent until
  she has answered.
- **Grading is on the server.** `answer` is an `Answer` (one shape per type) graded with
  `grade` from the stored question and the stored variant seed. Any `correct`, `score` or
  `result` the client adds is ignored. An answer that cannot be read for the type (unknown option
  id, wrong number of blanks, a free-response tick for a point that does not exist) is
  `invalid_input` and does not use up the question; a calculation with a missing or wrong unit
  is a graded wrong answer with feedback. Position defaults to the first unanswered one. A
  position is answered once: a second answer is `conflict`.
- **Self-graded types** (flashcard, free response, and those parts of a case) take her own
  judgement in the answer (`rating`, or `covered` rubric positions). Call `reveal` first to show
  the key; it never reveals the app-graded parts of a case.
- **Time.** `timeTakenMs` is stored when sent; otherwise the server measures from the previous
  answer (or the start of the session).
- `AnswerOutcome` is `{ attempt, result: GradeResult, reveal, citations, generalKnowledge,
  schedule, progress: { answered, total, finished }, next }`. `reveal` carries the explanation
  (with a calculation's numbers filled in), each option's correctness and rationale, the pairs,
  the accepted answers, the rubric and model answer, and for a case each part's. `schedule` is
  `{ rating, intervalDays, due }` when the question has a card. Answering the last question
  finishes the session.
- `SessionResults` is `{ session, summary: { total, answered, unanswered, correct, incorrect,
  accuracy, points, maxPoints, percent, timeTakenMs, durationMs }, items: [{ position,
  questionId, type, text, answered, correct, score, points, maxPoints, timeTakenMs, answer,
  result, tags, conceptIds, nodeIds }] }`. Unanswered items show no key. `text` is `null` for a
  question deleted for good. `finish` closes the session with the questions she answered;
  `abandon` closes it without finishing (its answers still count in the notebook and weak
  areas). A closed session takes no more answers (`conflict`).

### Notebook, weak areas, review schedule

| Method and path | Query | Returns |
|---|---|---|
| `GET /api/practice/notebook` | `nodeId`, `type` | `{ items: [{ questionId, type, timesMissed, firstMissedAt, lastMissedAt, correctRun, stillNeeds, question: QuestionSummary, reason }], counts: { total, byType } }`, newest miss first |
| `GET /api/practice/weak-areas` | `nodeId`, `minAttempts` (5), `minQuestions` (3), `weakBelow` (0.7) | `{ byTag, byConcept, byNode, unmatchedAttempts, thresholds }`; each area is `{ key, attempts, correct, accuracy, meanScore, questions, status, label }` with `status` `weak`, `ok` or `insufficient_data`; `label` is the readable path of a library area |
| `GET /api/practice/due` | `nodeId`, `examId`, `type`, `limit`, `utcOffsetMinutes` | `{ items: [{ question, card, overdueDays, intervals }], counts: { due, new, total, byDay: [{ date, count }] } }` |

- **Notebook (G11).** Exactly the pure rule `notebookEntries` over her stored attempts: a
  miss puts a question in; one correct answer takes it out (two in a row for a calculation);
  flashcards never enter. There is no manual removal. Questions in the trash are not listed.
- **Weak areas (G6).** `weakAreas` over her attempts, with each question's tags, concepts and
  every node above its lecture (so a course and a folder have figures too). An area stays
  `insufficient_data` until it has 5 attempts across 3 different questions.
- **Spaced repetition (G9).** One card per (her, question), FSRS-6 via `reviewCard`. Flashcards
  get one when they are created (new, due at once); other types join with
  `POST .../schedule`. Any answer to a question that has a card reviews it: a flashcard uses
  the rating she gave, other types `ratingFromGrade`. `due` lists reviews due now, most
  overdue first, then new cards. `byDay` forecasts the next 14 days (today includes anything
  overdue); `utcOffsetMinutes` says where her day ends (default 0, UTC). `intervals` previews
  the days to the next review for each of the four buttons.

## Exams

An exam belongs to a course, has a date and lists the lectures, folders or documents it
covers; each covered node must be inside the course. Code: `apps/server/src/domains/exams/`.
Reads need any signed-in caller (agents read exams to plan a review schedule backwards from
the date, M4); changing routes need a session or a write key; delete needs her session.

| Method and path | Body or query | Returns |
|---|---|---|
| `POST /api/exams` | `{ courseId, title, date, nodeIds?, notes? }`; `date` is `YYYY-MM-DD` | `201 { exam: ExamDetail }` |
| `GET /api/exams` | `courseId`, `from`, `to` (days), `cursor`, `limit` | `{ items: [ExamView + daysRemaining], nextCursor }` by date, soonest first |
| `GET /api/exams/upcoming` | `limit` (10), `withinDays`, `utcOffsetMinutes` | `{ items: ExamDetail[] }`: exams from today on, soonest first (the home screen, M2) |
| `GET /api/exams/:id` | `utcOffsetMinutes` | `{ exam: ExamDetail }` |
| `PATCH /api/exams/:id` | any of `title`, `date`, `nodeIds`, `notes` | `{ exam }` |
| `DELETE /api/exams/:id` | none | `204`. *Session.* The material it covered is untouched. |

`ExamView` is `{ id, courseId, courseName, title, date, notes, nodeIds, coverage: [{ nodeId,
name, path }], createdBy, createdAt, updatedAt }`. `ExamDetail` adds `daysRemaining` (whole days
from today, 0 on the day, negative once past) and `progress`: `{ questions, attempted,
attemptedShare, attempts, correct, accuracy, dueCards, newCards, notebook }`, over the live
questions filed under the covered nodes and everything below them (`attemptedShare` and
`accuracy` are `null` until there is something to divide). A course in the trash hides its
exams; a covered node deleted for good drops out of the list.

An exam is also a session scope (`{ kind: "exam", examId }`, or `examId` on `missed` and `due`
scopes, and a filter on the question list and the due deck): the questions in scope are those
filed under the covered nodes.
## References

Her saved outside references (docs/references.md). Code: `apps/server/src/domains/references/`.
Reads need any signed-in caller; create and change a session or a write key; delete her session.
At most 500 per person, 20 places per reference; addresses are http or https only, without a
user name or password.

| Method and path | Body or query | Returns |
|---|---|---|
| `GET /api/references` | `q` (words in title, note, address), `kind`, `nodeId` with `within` (default true: also anything inside it), `courseId`, `favourite`, `cursor`, `limit` (100, at most 500) | `{ items: SavedReference[], nextCursor }`, pinned first, then newest |
| `POST /api/references` | `{ title, url, note?, kind?, nodeIds?, favourite? }` | `201 { reference }` |
| `GET /api/references/:id` | none | `{ reference }` |
| `GET /api/references/:id/used-in` | none | `{ items: [{ documentId, documentTitle, nodeId, blockId }] }`: blocks whose `references` name it (by id or address) |
| `PATCH /api/references/:id` | any of the create fields | `{ reference }` |
| `DELETE /api/references/:id` | none | `204`. *Session.* |

`SavedReference` is `{ id, title, url, note, kind, source ("pharmguides" or "lexicomp" by host, or null),
favourite, places: [{ nodeId, name, kind, path, courseId, courseName, trashed }], createdBy,
createdAt, updatedAt }`. Places are courses, folders, lectures or documents. A place in the trash
keeps its tie (marked `trashed`, left out of `nodeId` and `courseId` filters) and it returns with the
place; deleting the place for good removes the tie and keeps the reference; duplicating a place ties
the copy too. Search (`GET /api/search`) has the hit kind `reference`.

A block may carry `references: [{ title, url, referenceId? }]` (at most 5): outside references it
draws on, shown as their own chips apart from its citations. A generated block with references
satisfies the citation rule.

## Side notes

Her private notes in the margin of a document (docs/side-notes.md), "margin notes" in code. Code:
`apps/server/src/domains/margin-notes/`. Each note sits beside one block (its id, plus optional quoted
words) and is stored apart from the blocks: writing one never changes the document, its review state,
its revision number or its history.

Reading needs any signed-in caller (her session or any API key). Adding, changing, moving and deleting
need **her browser session**: a write scope is not enough, every API key gets `forbidden` ("Side notes are
hers: an agent can read them, not write them."; a read-only key gets `read_only_key`). Another person's
document or note, a malformed id, and a document in the trash all answer `not_found`, the same as a
missing one. At most 300 notes per document.

| Method and path | Body | Returns |
|---|---|---|
| `GET /api/documents/:id/margin-notes` | none | `{ items: MarginNote[] }`, oldest first, resolved and detached ones included |
| `POST /api/documents/:id/margin-notes` | `{ blockId, text, quote?, colour? }` | `201 { note }`. *Session.* |
| `PATCH /api/documents/:id/margin-notes/:noteId` | any of `{ text, colour, resolved }` (at least one) | `{ note }`. *Session.* |
| `DELETE /api/documents/:id/margin-notes/:noteId` | none | `204`. *Session.* |
| `POST /api/documents/:id/margin-notes/:noteId/reattach` | `{ blockId, quote? }` | `{ note }`. *Session.* |

`MarginNote` is `{ id (mgn_...), documentId, blockId, quote, text, colour, resolved, resolvedAt, detached,
detachedAt, snippet, createdAt, updatedAt }`.

- `text` is plain text with line breaks kept, 1 to 4000 characters after trimming. `quote` is at most 300
  characters; blank is null (the whole block). `colour` is a colour token (`yellow`, `blue`, `pink`,
  `green`, ...) or null; a raw colour such as `#ff0000` is `invalid_input`.
- `blockId` must be one of the document's current blocks, else `not_found` with a hint to read the
  document. `snippet` is the block's text when last seen, trimmed to 160 characters.
- `resolved: true` sets `resolvedAt` (kept if it was already resolved); `false` clears it.
- **Following the blocks.** Every document write updates the notes in the same transaction: a note
  whose block is still there stays attached and its snippet follows the block's text; a note whose
  block is gone (deleted, or replaced with fresh ids by `replace_generated`) becomes `detached`
  (`detachedAt` is when it first went missing) and keeps its last snippet. Moving blocks keeps their
  ids, so notes follow. Restoring a revision that brings the block back attaches the note again. None
  of this changes a note's `updatedAt`.
- `reattach` moves a note (usually a detached one) beside another block of the same document: it sets
  the block and quote (left out: none), clears `detached` and refreshes the snippet.
- A document deleted for good takes its notes with it. Duplicating a document or its node copies no
  notes: they are her remarks on that one copy.
- Each write adds a change feed entry (`margin_note.added`, `margin_note.changed`,
  `margin_note.deleted`, `margin_note.reattached`; object type `margin_note`, with `documentId` and
  `nodeId`) whose summary names the document but never her words. Search (`GET /api/search`) has the
  hit kind `margin_note`; agents read notes with the MCP tool `side_notes`.

## Notifications

Short messages left for her about something done in her account (docs/notifications.md). Code:
`apps/server/src/domains/notifications/`. Per user: another person's notification answers `not_found`,
like a missing one. Reading needs any signed-in caller; leaving one needs a session or a write key
(a read-only key gets `read_only_key`); closing and clearing need **her browser session**, so every API
key gets `forbidden`. Request bodies are limited to 16 KB.

| Method and path | Body | Returns |
|---|---|---|
| `GET /api/notifications` | none | `NotificationList`: `{ items: Notification[], unread }`. Her uncleared ones, newest first, at most 100; `unread` counts the new ones among all uncleared. |
| `POST /api/notifications` | `{ title, body?, link? }` | `201 { notification }`. *Session or write key.* |
| `POST /api/notifications/:id/dismiss` | none | `{ notification }` with `dismissedAt` set. Closing again returns it unchanged. A cleared one is `not_found`. *Session.* |
| `POST /api/notifications/:id/clear` | none | `{ cleared: 1 }`. Removes that one from her list (marked cleared, like "Clear all" for one). Already cleared or not hers: `not_found`. *Session.* |
| `POST /api/notifications/clear` | none | `{ cleared }`, how many were marked. *Session.* |

`Notification` is `{ id (ntf_...), title, body, link, from, createdAt, dismissedAt }`.

- `title` is 1 to 120 characters after trimming; `body` is plain text up to 2000, default empty; `link` is
  null or a path of the app starting with one `/` (at most 500 characters; `//x`, web addresses, `/api/...`,
  `/login` and `/mcp` are `invalid_input`). Unknown fields are refused.
- `from` is the API key's name for a key, and the person's own name for a session.
- Clearing marks the rows (`cleared_at`) and closes any still new; nothing is deleted.

## Requests

The request queue (features L1 to L5): she leaves a request, an agent claims it over MCP or
HTTP, does the work and replies. Types are `StudyRequest`, `StudyRequestWithContext`, `RequestTarget`,
`RequestKind`, `RequestStatus` and `RequestCounts` from `@notes/schema`; the state machine is
`REQUEST_TRANSITIONS` and `canTransition`.

A **target** is one of `{ type: "library" }`, `{ type: "node", nodeId }`, `{ type: "document",
documentId }`, `{ type: "block", documentId, blockId }`, `{ type: "source", fileId, pageId? }`
or `{ type: "question", questionId }`. A block target records its document so the request
survives the block being replaced when the document is regenerated: the request then points at
the document and says so in `context.note`. The target must exist for her and not be in the
trash. `kind` is `wrong`, `unclear`, `expand`, `more_like_this`, `make_questions`, `summarise`,
`quiz_me` or `other`; only `other` needs a `message`, unless the request carries saved
`instructions` or attached files.

| Method and path | Body or query | Returns |
|---|---|---|
| `POST /api/requests` | `{ target, kind?, message?, instructions?, attachments? }` (hers) | `201 { request }` |
| `GET /api/requests` | `status` (one or more, comma separated; default: all but `cancelled`), `targetType`, `nodeId`, `documentId`, `blockId`, `fileId`, `questionId`, `order` (`newest` or `oldest`), `cursor`, `limit` | list of `StudyRequestWithContext` |
| `GET /api/requests/counts` | | `{ counts: { waiting, in_progress, done, declined, cancelled, open } }`; `open` is waiting plus in progress, for the badge |
| `GET /api/requests/:id` | | `{ request }` |
| `PATCH /api/requests/:id` | `{ kind?, message? }` (hers, while `waiting`; the target never changes) | `{ request }` |
| `POST /api/requests/:id/cancel` | none (hers; `waiting` or `in_progress`) | `{ request }` with status `cancelled` |
| `POST /api/requests/:id/reopen` | `{ note? }` (hers; `done` or `declined`) | `{ request }`, `waiting` again, with a `reopens` entry keeping the earlier reply |
| `POST /api/requests/:id/claim` | `{ ttlSeconds? }` (agent) | `{ request }`, `in_progress` |
| `POST /api/requests/:id/release` | none (the agent that holds it) | `{ request }`, `waiting` |
| `POST /api/requests/:id/complete` | `{ reply, links?, acknowledgeUnsourced? }` (the agent that holds it) | `{ request }`, `done`; numbers with units in the reply that are not in the request's target, its attached files, her message or the `links` are refused (`invalid_input`, naming them) unless `acknowledgeUnsourced: true` |
| `POST /api/requests/:id/decline` | `{ reason }` (any agent when `waiting`; the holder when `in_progress`) | `{ request }`, `declined` |

- **Who may do what.** Creating, editing, cancelling and reopening need her browser session:
  an agent key gets `forbidden` with the rule in the message. Claiming, releasing, completing
  and declining need an API key with write scope: her session gets `forbidden`. A read-only
  key reads (including the counts) and is refused every change with `read_only_key`. Reading
  works for both.
- **Attached files.** `attachments` on `POST /api/requests` is a list of up to 20 file IDs, each
  once, in the order she added them: files she uploaded first through `POST /api/uploads` (the
  normal upload route, same size and type limits). Each must be hers and not in the trash
  (`not_found` naming the ID, or `conflict`). Files still in the inbox are filed when the request
  is made, through the files domain (a `file.filed` change like any filing): under the nearest
  lecture at or above the target; otherwise in a folder of the course's Sources section, or that
  section; otherwise, for anything else inside a course (a study guide, a practice item), the
  course's Sources section. A request on the whole library, a term, or a file in the inbox leaves
  them in the inbox; a file already filed somewhere stays there. Table `request_attachments`
  (`0970_request_attachments.sql`). Every request the API returns (her list, the agent's list, a
  single request, the result of every change) carries `attachments`: `{ fileId, name, state, type,
  bytes, pageCount, status, nodeId }`, where `state` is `available`, `trashed` (in her trash; the
  request stays visible, unlike a request whose target is trashed) or `deleted` (gone for good:
  the name she attached it under, everything else null). Attachments are set when the request is
  made; `PATCH` does not change them, and with files attached `PATCH` may empty the message of
  an `other` request.
- **Context for an agent.** Every item of a listing carries `context`: the target's `name`,
  its library `path`, a short `preview` (the block's, document's, page's or question's first
  words), the library `nodeId`, and a `note` (a regenerated block, a trashed or deleted target).
  A listing therefore has what an agent needs to start without further calls.
- **Claims.** A claim lasts 30 minutes (`ttlSeconds` asks for 60 seconds to 24 hours). After
  that the request is `waiting` again with no claimant, so a crashed agent never blocks it.
  Another agent claiming a live claim gets `conflict` with the time it ends. The holder
  claiming again renews it. Completing after the claim ran out is `conflict` ("claim it
  again").
- **Replies.** `reply` has `text`, `links` (up to 50: `node`, `document`, `block`, `question`,
  `concept` or `source`, each with an optional `label`), `by`, `at` and `unsourcedFigures` (true when the
  agent acknowledged figures its sources do not contain, with them in `unsourcedFigureList`; the app
  shows "contains figures not found in your notes"; absent on older replies). A decline stores its
  reason as the reply's text. A request closed by the server (what it was about was deleted
  for good) is `declined` with `by: { type: "system" }`.
- **Edit protection.** `RequestsPort.verifyForEdit(userId, requestId, { documentId, blockId?,
  keyId })` is true only when the request is claimed and unexpired, claimed by that key, and
  asks about that document (any block) or that block. Whole-document operations (no `blockId`)
  are not covered by a block request, and requests on the library, a node, a source or a
  question never lift protection. The integrator calls it before the documents domain accepts
  a `requestId`.
- **Trash and delete.** Requests on trashed nodes, documents, blocks or files are hidden from
  lists, counts and reads until restored; the hooks `onNodeTrashed`, `onNodeRestored`,
  `onNodeDeleted`, `onFilesTrashed`, `onFilesRestored`, `onFilesDeleted`, `onQuestionsDeleted`
  and `onDocumentsDeleted` do this. Open requests on things deleted for good are closed
  (`declined`, system reply); finished ones stay as history.
- Errors: `not_found` for another user's request or target, `conflict` with a hint listing the
  moves still possible from the current status, `invalid_input` with an example.

## Concepts

The structured layer (features F1 to F5; the data for G12): typed concepts and relations with
sources. Types are `Concept`, `Relation`, `ConceptSummary`, `ConceptPage`, `GraphResult`,
`PathResult`, `FilterResult`, `ComparisonResult`, `BrandGenericPair` and `BulkUpsertResult`.
See [concepts.md](concepts.md) for the model.

| Method and path | Body or query | Returns |
|---|---|---|
| `GET /api/concepts` | `type`, `q`, `cursor`, `limit` | list of `ConceptSummary`, alphabetical (relevance with `q`) |
| `GET /api/concepts/search` | `q`, `type`, `limit` | `{ items: ConceptSearchResult[] }`: a `ConceptSummary` plus `matched` (`{ field: "brand" \| "generic" \| "alias", text }`, or null when the name itself matched); prefix match on names, aliases, generic and brand names |
| `GET /api/concepts/types` | | `{ concepts, relations }`: the concept types and the relation rules (the validity table) |
| `GET /api/concepts/brand-generic` | `classId?`, `limit?` | `{ items: BrandGenericPair[] }` for the drill |
| `GET /api/concepts/path` | `from`, `to`, `maxHops?` (default 6, at most 8), `relationTypes?` | `PathResult` |
| `POST /api/concepts/query` | a `ConceptFilter` (read only, so a read key may call it) | `FilterResult` |
| `POST /api/concepts/compare` | a `ComparisonInput` (read only) | `ComparisonResult` |
| `POST /api/concepts/bulk` | `{ concepts, relations, partial? }` | `BulkUpsertResult`; atomic refusal is `invalid_input` listing every problem |
| `POST /api/concepts` | `ConceptInput` | `201 { concept, suggestions }` |
| `GET /api/concepts/:id` | | `{ concept, redirectedFrom }`; a merged concept's old ID returns the survivor |
| `GET /api/concepts/:id/page` | | `ConceptPage`: relations grouped by type in both directions, mentions, questions, sources, look-alikes |
| `GET /api/concepts/:id/graph` | `hops` (1 to 4), `maxNodes` (at most 200, default 60), `relationTypes` | `GraphResult` |
| `GET /api/concepts/:id/suggestions` | | `{ items }`: look-alikes that might be the same concept |
| `PATCH /api/concepts/:id` | `UpdateConceptInput` | `{ concept }` |
| `DELETE /api/concepts/:id` | none; browser session only | `204`; its relations go with it |
| `POST /api/concepts/:id/merge` | `{ mergeId }` | `{ concept, mergedId, relationsMoved, relationsDropped }` |
| `POST /api/concepts/:id/review` | `{ status }`; browser session only | `{ concept }` |
| `POST /api/concepts/:id/name-check` | none | `{ concept }`; `conflict` while the check is off |
| `POST /api/concepts/name-checks` | `{ limit? }` | `{ checked, remaining }`: unchecked drugs checked now |
| `GET /api/relations` | `from` or `to` (a concept), `type?` | `{ items: Relation[] }` |
| `POST /api/relations` | `RelationInput` | `201 { relation }` |
| `GET`, `PATCH`, `DELETE /api/relations/:id` | `UpdateRelationInput` for PATCH; DELETE is browser session only | `{ relation }` or `204` |
| `POST /api/relations/:id/review` | `{ status }`; browser session only | `{ relation }` |

- **Citation rule.** A concept or relation an agent adds needs at least one citation or
  `"generalKnowledge": true` (never both). Her own are exempt. Citations are checked through
  the source lookup: a page that does not exist, or a quote not in its transcript, is refused
  with the path and an example. Adding to a concept that already exists needs no new citation.
- **Identity.** A concept is the pair of type and normalised name (case, accents, punctuation
  and spacing flattened). `POST /api/concepts` of an existing one is `conflict` naming it; the
  bulk call matches it and updates. Look-alikes (another salt, an alias, a one-letter slip) are
  returned as `suggestions` and never merged for you.
- **Edit protection.** An agent may rewrite a concept's or relation's text only when it is its
  own work and unreviewed. After she edits or reviews it, `PATCH` by an agent is `forbidden`
  and a bulk upsert only adds (aliases, brand names, citations) and lists what it left alone in
  `protectedFields`. Merge by an agent needs both concepts to be unreviewed agent work.
- **Bulk upsert.** Up to 200 concepts and 500 relations. Relations name their ends by ID or by
  `{ type, name }`, which may be a concept created earlier in the same call. Atomic by default
  (any problem: nothing is written, `applied: false`, items that were fine show
  `not_applied`); `partial: true` writes the valid items and reports `rejected` ones. Each
  problem has `path`, `message` and `example`. Per item: `created`, `updated`, `unchanged` or
  `rejected`; `skipped` counts unchanged plus rejected.
- **Relations** are valid only between certain concept types (`GET /api/concepts/types`);
  a refusal explains the rule, says if the ends look swapped, lists what does fit and gives an
  example. `interacts_with` and `related_to` read the same from either end and are stored once;
  `interacts_with` may carry `{ severity, effect }`.
- **Filters** (`POST /api/concepts/query`): `with_relation` (every concept with relation `R` to
  a target, through its class by default, with the supporting citations), `in_class` (drugs in
  a class and its subclasses) and `sharing_mechanism` (drugs sharing a mechanism with one drug).
  Every row says whether it matches directly or through a class and carries the citations of
  the relations it rests on.
- **Comparison** returns data, not a rendered table: columns, then one row per drug with a
  cell per attribute (`values` each with citations, and `inheritedFrom` when `includeClass`
  filled it from a class).
- **Merge.** The survivor keeps both sets of aliases (the old name becomes an alias), brand
  names, citations (up to 50) and relations; relations that would become a loop, or repeat one
  the survivor already has, are dropped after their citations are moved. The old ID keeps
  working as a redirect.
- Errors follow the conventions above. Read-only keys read everything, including the query,
  compare and path routes, and are refused every change.

## Canvas

The canvas is the second view of a document (see [canvas.md](canvas.md)): its blocks as cards,
joined by connectors and grouped in frames. One canvas per document, found by the document ID,
created from the document's headings and blocks on the first read. Types are `Canvas`, `Card`,
`Connector`, `Frame`, `CanvasOp` and `SetCanvasStructureInput` from `@notes/schema`.

| Method and path | Body or query | Returns |
|---|---|---|
| `GET /api/documents/:id/canvas` | | `{ canvas, blocks, documentTitle }` (the document's blocks in reading order; the canvas shows a subset). Derives the canvas on first read. |
| `POST /api/documents/:id/canvas/ops` | `{ ops, expectedRevision?, requestId? }` (`documentId` may be repeated inside; a different one is refused) | `{ canvas, report }`. Ops in order, all or nothing: `add_card`, `update_card`, `remove_card`, `add_connector`, `update_connector`, `remove_connector`, `add_frame`, `update_frame`, `remove_frame`, `add_to_frame`, `remove_from_frame`; hers alone: `place_cards`, `release_pins`, `insert_items`. |
| `PUT /api/documents/:id/canvas/structure` | `SetCanvasStructureInput` without coordinates: `cards`, `connectors?`, `frames?`, `allowSelfLinks?`, `expectedRevision?`, `requestId?` | `{ canvas, report }`. `report` has `added`, `updated`, `removed`, `skipped` (what she made, edited or pinned, with the reason) and `refs` (your short names to the new IDs). Sending the same body twice changes nothing. |
| `PUT /api/documents/:id/canvas/placements` | `{ placements: [{ id, x, y, width?, height? }] }` | `{ canvas, placed, ignored }`. Her drags become pins. **Browser session only** in practice: an agent key gets `forbidden`. |
| `POST /api/documents/:id/canvas/arrange` | `{ releasePins? }` (optional body) | `{ canvas, report }`. Forgets the cached layout, and with `releasePins` her pins; every open view lays the map out again. Hers alone. |
| `GET /api/documents/:id/canvas/layout-cache/:variant` | `variant` is `wide` or `tall` | `{ positions }` (card ID to `{ x, y }`), `204` when none |
| `PUT /api/documents/:id/canvas/layout-cache/:variant` | `{ positions }` | `{ saved }`. Positions of unknown or pinned cards are dropped. Not a structure change: no revision, no feed entry. Hers alone. |
| `GET /api/documents/:id/canvas/events` | | Server-Sent Events, below |

Reads need any signed-in caller; every changing route needs a write key or a session
(`read_only_key` otherwise). Another user's document, and a document in the trash, is
`not_found` on every route, events included.

- **What an agent sends.** Structure only: cards, connectors, frames, never coordinates. The
  app lays the canvas out (in the browser; the server stores no layout, only the cache above)
  and anything she drags stays where she put it.
- **The pin rule.** An agent never moves, resizes or deletes a card she created, edited or
  pinned, and never changes or deletes her connectors and frames, unless it passes a
  `requestId` the requests domain confirms: a request of hers that this very key has claimed,
  still in progress, and about **this document** (a request on a single block does not cover
  canvas items). Refused ops give `403 forbidden` naming the rule; a `requestId` that does not
  count adds a problem at `$.requestId` saying why. `PUT .../structure` does not fail on
  protected items: it keeps them and lists them in `report.skipped`.
- **Concurrency.** `expectedRevision` on ops and structure: a mismatch is `409 conflict` whose
  first problem names the current revision. Without it the last write wins. Placements never
  conflict: they are absolute and idempotent per card, ignore revisions (a debounced drag from a
  stale tab is not lost), repeat harmlessly (an unchanged pin writes nothing), and a card that
  is gone is listed in `ignored` instead of failing the batch.
- **Invalid input** is `400 invalid_input`. The body is the shared `{ error }` with the
  problems the validators found: `error.problems` is a list of `{ path, message, example }`
  (paths like `$.ops[1].id`); the same list is also at the top level as `problems` (and the first
  message as `message`), which is where the web store reads it.
- **Following the document.** A document write (insert, delete, move, regenerate, restore) updates
  the canvas in the same transaction: new blocks become unpinned cards (new headings frames),
  deleted blocks' cards and their connectors go, pins stay. Duplicating the library node copies
  the canvas with fresh IDs; deleting it for good deletes it; trashing hides it until restore.
- **Change feed** (`GET /api/changes`): objects of type `canvas`, actions `canvas.arranged` (an
  agent set the structure, or she arranged), `canvas.edited` (an agent's ops), `canvas.placed`
  (hers), `canvas.synced` (the document changed),
  with the canvas revision. **Activity log**: agent canvas writes in plain words ("Arranged the
  study map for Beta blockers into 4 frames").
- **Events.** `event: canvas`, `id: <revision>`, `data: ` the whole `{ canvas, blocks,
  documentTitle }`, after every change to the canvas or to the document's blocks (messages for a
  burst of writes are coalesced). Every message is the full state, so a missed one costs nothing
  and the browser's automatic reconnect needs no replay (`retry: 3000`). A `: ping` comment every
  25 seconds keeps an idle stream open through the reverse proxy; the response sets
  `Cache-Control: no-cache, no-transform` and `X-Accel-Buffering: no`. The stream ends when the
  document leaves for the trash or is deleted.
