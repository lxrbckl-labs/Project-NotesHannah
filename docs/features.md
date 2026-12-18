
# Feature list, version one

Draft. Each line has an ID so it can be kept, cut or moved by name. **Later** means
proposed for after the first release. See [architecture.md](architecture.md) for the design behind it.

## A. Accounts and access

- **A1** Login with username and password. Accounts created by an admin command; no sign-up page.
- **A2** Brute-force protection: attempt limits per account and per address, growing delays.
- **A3** Stay signed in per device; sign out; sign out everywhere.
- **A4** Change password.
- **A5** API keys in settings: create, name, read-only or read-write, revoke, last-used time.
- **A6** Data separated per user.
- **A7** *Later:* passkeys.

## B. Upload and inbox

- **B1** File picker upload, several files at once. Accepted, read from the content and never from the
  name: PDF; slides (PowerPoint .pptx, .pptm, .ppsx, .ppt; OpenDocument .odp); Word handouts (.docx, .docm,
  .doc; OpenDocument .odt); and images: JPEG, PNG, HEIC, WebP, GIF, TIFF, AVIF, BMP. Every one becomes
  page images: a TIFF gives one page per image in it, a GIF, WebP or AVIF animation keeps its first frame
  (the viewer's file details say so). SVG (it can carry scripts) and spreadsheets are refused with a message
  that says what to send instead. The viewer's "Download original" returns the file exactly as uploaded, as
  an attachment.
- **B2** Agent upload links, batch-capable.
- **B3** Inbox list with a status per file: uploaded, converted, transcribed, filed, failed.
- **B4** Sandboxed conversion to page images; originals kept untouched.
- **B5** Native text pulled from PPTX, PDF and Word or OpenDocument files, including speaker notes (PPTX). Photos have none.
- **B6** Limits and clear errors: size, page count, password-protected files.
- **B7** Retry a failed upload or conversion.
- **B8** *Later:* resumable uploads.

## C. Library

- **C1** Tree of courses, folders and documents: create, rename, move, duplicate, trash.
- **C2** Trash with restore. Permanent delete only by her, only from the trash.
- **C3** Touch-friendly move (long-press menu, move-to sheet); drag and drop on a laptop.
- **C4** Full-text search across transcripts and study material. Since 2026-11-30 every search
  field finds and feels like the header search: words with case and accents ignored, each word
  the start of a word; Down goes into the results, Up from the first (or Escape) back to the
  field, Enter opens the first; the words that matched are marked. The Concepts page ranks terms
  by relevance, says which brand, generic or alias matched ("Brand name: Lopressor"), and lists
  the same words in her study material, side notes, questions and transcripts under "Also in
  your notes", with the PharmGuides link below. The concept pickers (Ask a question, Compare)
  match and use the keys the same way. The References filter matches title, note and address as
  the header's "Your saved references" group does, title matches first, and offers PharmGuides
  when nothing of hers matches. "Find a block" in the editor matches every word, accents ignored.
  The shared pieces live in `apps/web/src/features/search` (`SearchField`, `useResultKeys`,
  `useDebounced`, `rows.tsx`, `match.ts`).
- **C5** Recents and favourites.
- **C6** Source viewer: the original page beside its transcript.
- **C7** *Later:* tags.
- **C8** Whole-library tree page (added 2026-11-15, from what she said she wants most): the
  library home on every device is one page showing everything as a tree, including her
  uploaded files as leaves. She clicks into an item and back out, and the tree is exactly
  as she left it (same rows open, same scroll position).

## D. Documents and blocks

- **D1** Page view with a block editor. Typing shortcuts at the start of a paragraph: `# `, `## `, `### ` headings; `- ` or `* ` bullets; `1. ` numbers; `[] ` checklist; `> ` quote; `!! ` warning callout; `?? ` tip callout; `---` then Enter (or `--- `) a divider. An empty document can start with the caret ready in one paragraph (`startWriting`).
  - Typing marks inside text: `**bold**`, `*italic*` or `_italic_`, `` `code` ``, `~~strike~~` and `==highlight==` turn into the mark when the closing characters are typed.
  - From tablet width up, editing puts the formatting tools inside the document's bar, as in a word processor (2026-12-01: one bar, no second row): undo and redo, a block style dropdown (Text, Heading 1 to 3, Quote, the three lists, Callout), bold, italic, underline, strikethrough, code, highlight, block colour, link, list toggles, indent and outdent, Insert (the full block menu) with one-tap table, callout and divider, and a cheat sheet of every shortcut. They fill the bar from the left, in the same rounded surface and at the same control size as the document's controls, which stay on the right where they are in Read mode (the Read / Edit switch never moves). They follow the block and the marks where the caret is. Short of room, the bar measures itself and moves tools into a "More" menu (with their keys), in this order: the shortcuts cheat sheet and the full-screen button, the one-tap inserts, indent, lists, the colours and link, strikethrough and code; then Insert shortens to its plus and then goes into More (the "9 to review" count that used to shorten here is gone, see D10), undo and redo and the style dropdown follow, and bold, italic and underline go last. Below 640px of bar Read and Edit show their icons only, in both modes. It never wraps or scrolls. On a computer a small bubble over selected words keeps the inline marks; on a phone the bar keeps the document's controls only and the formatting tools sit in a bar above the keyboard.
  - The save state ("Saving…", "Saved", or a red "Not saved" / "Changed elsewhere" with Retry or Reload) sits on the line under the document's title, not in the bar; the two quiet words take the same room so the line never moves. When a save has failed and that line has scrolled out of sight, a red cloud at the start of the bar says so and does the fix.
  - From tablet width up the document reads as a sheet of paper on the desk; wide tables scroll sideways inside their own box.
- **D1a** Pressing on text never moves it (2026-12-12). A block's own editing tools (a table's row and column buttons, a drug card's empty sections, a comparison's title field, the image and mnemonic fields) appear and go away only once a press or tap is over (`ui/gesture.ts`). Before, they appeared on the press itself and pushed the text down: on a tablet the first tap on a table landed a row up, and on a computer a drag across a table's words selected page text that no editor held, so the highlighter did nothing.
- **D1b** The first drag over words selects them (2026-12-12). Text becomes an editor where she presses; that press used to cancel the browser's drag-to-select, so the first drag across a block not yet being typed in left only a caret and the highlighter had nothing to color. The press now carries on into the editor and selects to the pointer until the button is let go (`editor/dragSelect.ts`).
- **D2** Basic blocks: heading, paragraph, lists, quote, divider, table, image.
  - Tables resize like a word processor's (2026-12-12, her request; comparisons too and no selecting first since 2026-12-13): in Edit mode, on any table or comparison table, drag a column's right edge or a row's bottom edge (a thin blue line shows on the edge when pointed at; on a touch screen the strip is wider and the line shows faintly). Arrow keys move a focused edge 16px. Once a column is dragged, every column keeps the width it had on screen and wraps its text at that width, at every table density; "Fit columns to text" under the table (or a double-click on a column edge) lets them size to their text again. A row can be made taller, never shorter than its text; a double-click on its edge fits it back. The sizes are saved with the table (`columnWidths`, `rowHeights` in blocks.md), show in Read mode too, and follow when rows or columns are added or removed. On a comparison the drug column resizes too. A press on an edge that does not move passes through to the cell (or button) under it, so a click at a cell's border still types in the cell.
  - A press anywhere in a table cell, its padding included, starts typing in that cell.
- **D3** Callouts and colour highlights.
- **D4** Drug card: name, class, mechanism, indications, adverse effects, interactions, counselling points.
- **D5** Comparison table built from concepts.
- **D6** Mnemonic block.
- **D7** Labelled image with tappable hotspots.
- **D8** Mind map block.
- **D9** Source chip on any block, opening the page it came from.
- **D10** Uncertainty flags on a block. The review marks were removed from the web app on 2026-12-03
  (Alex's word, PR 1, `e8d1379`): nothing asks her to check an assistant's work. Gone: the "to review" count and
  its hide segment in the document bar, the banner under the title, the "Unverified" pill and "Mark reviewed" on
  each block, the orange margin bar, the block menu items, the outline counts, the two hotkeys, the concepts badge
  in the sidebar, and the badges and buttons on a concept's page. Kept: the "Not from your notes" marker, the
  who-wrote-this button, source chips and flags. The server, the schema and the database are unchanged: blocks
  and concepts still carry `review`, agents may still send it, and her own or reviewed blocks stay protected from
  agents ([blocks.md](blocks.md)); the app never shows it. Transcript review on a file's page (section V) is a
  separate feature and stays.
- **D11** Each block records who last edited it; agent regeneration leaves her edits alone.
- **D12** Revision history and restore per document.
- **D13** Outline panel.
- **D14** *Later:* flowchart and diagram block.
- **D15** View button in the document bar (2026-11-30, from her ask for smaller tables and a full-screen page): one
  icon (sliders) opening a small popover with two rows of choices, both kept in this browser
  (`ui/viewPrefs.ts`, `ui/ViewMenu.tsx`; attributes `data-doc-tables` and `data-doc-page` on `<html>`, rules in
  `documents.css`, screen only, so printing keeps the normal layout).
  - **Tables: Comfortable / Compact / Dense** for table and comparison-table blocks. Comfortable is the original
    look. Compact (the default) and Dense shrink text, padding and the narrowest column, and let a table take
    exactly the page's width so cells wrap before it scrolls; a table that still does not fit scrolls sideways
    in its own box. On a computer: block tables 16px with 10/14px cell padding and 112px columns (Comfortable),
    14px, 6/10px, 96px (Compact), 12px, 4/7px, 72px (Dense); comparison tables 14px cells and 12px heads with
    12/14px padding and 144px columns (Comfortable), 13px and 11.5px, 7/10px, 112px (Compact), 12px and 11px,
    4/7px, 88px (Dense). The header row and first column keep their fill and weight.
  - **Page: Normal / Wide / Full screen.** Wide lifts the reading width's cap: the sheet runs the width of the
    content area with its usual margins (no Wide on a phone, where the page already is the full width).
    Full screen hides the app's top bar (and its tabs), the left sidebar, the right panel, the phone's tab bar
    and the document's own sidebars; the document's header and bar stay, with "Exit full screen" in the bar
    (on a phone in the View button's place). From tablet width up the bar also has a full-screen button beside
    View (2026-12-01): one press in and out, pressed while full screen is on, the same state as the View menu;
    while editing short of room it waits in "More". Asking for a panel (Outline, Side notes, the Panels menu)
    brings the sidebars back as they were. Escape, `F` or the button leave it, and so does leaving the page.
    Full screen is never remembered: a reload comes back to Normal or Wide. The browser's own full-screen
    mode is not used.

## E. Canvas (removed 2026-12-13)

The canvas view of a document (E1 to E7) was removed; a document is only a page. The IDs stay unused so
older references still read.

## F. Concepts

- **F1** Typed concepts and relationships, stored with their sources.
- **F2** Concept page: everything known about a drug or class, linking to the notes.
- **F3** Concept graph view, centred on one concept.
- **F4** Drug-name check against RxNorm.
- **F5** Filter across courses (for example, every drug with a given adverse effect).

## G. Practice

- **G1** Question blocks: multiple choice, select-all, matching, fill-in-the-blank,
  calculation, flashcard, case (a vignette with linked questions), free response.
- **G2** Practice session: choose scope (course, lecture, folder or concept), formats and length.
- **G3** App grades the objective types and calculations; she self-grades free response and cases.
- **G4** Explanation and source link on every question.
- **G5** Attempt history and results.
- **G6** Weak-areas view.
- **G7** Flashcard review deck.
- **G8** Agents can read results over MCP to build targeted practice.
- **G9** Spaced-repetition scheduling for flashcards (moved into the first release 2026-11-15).
- **G10** *Later:* timed exam mode.
- **G11** Missed-questions notebook: every question she gets wrong is collected
  automatically, can be retried, and leaves the notebook once answered correctly.
- **G12** Brand and generic drill: a matching mode over the drugs in her notes (brand
  name, generic name, class), built from the concepts with no extra authoring.
- **G13** Favorites in Practice (2026-12-03, her ask): each lecture, folder, course and exam on the
  Practice page has a star. Starred rows sit at the top, and an All / Favorites switch beside "What to
  practice" shows only them. A lecture, folder or course star is the library's own favorite (the
  `favourite` field), so starring it here or in the library is the same star. The switch is remembered
  in this browser (`notes-practice-filter`).
- **G14** Questions she has down are set aside (2026-12-04, her request): a question whose last three
  answers were all correct is no longer picked for a session while other questions in the scope remain.
  One wrong answer brings it back. When everything else is used up, mastered questions fill the session,
  longest unseen first. Each question type's share of a session now follows how many of its questions
  are not yet mastered (before, every type got an equal share, so a type with 10 questions was asked
  again and again beside one with 600). The missed-questions notebook and the due deck are unchanged.
  Code: `buildSession`, `isMastered` and `MASTERY_STREAK` in `packages/schema/src/practice/session.ts`.
- **G15** A question placed in a lecture opens ready to answer (2026-12-17, her request): Open on a
  "Practice question" block starts a practice session of that one question (`/practice?question=<id>`),
  and Back returns to the lecture. A question found in search (`/question/<id>`) opens the same way. A
  question that is in the trash shows a message on the Practice page. Links to a question from a request
  reply or a concept page still open the lecture it belongs to. Code: `autoStartQuestionId` in
  `PracticeApp.tsx`, `mounts/PracticeScreen.tsx`, `mounts/QuestionRedirect.tsx`.

## K. Citations

Added 2026-11-15. Everything generated says where it came from, and she can click
through to see it.

- **K1** Every generated block and every practice question carries one or more citations.
  A citation names the source file, the page, the quoted passage from the transcript,
  and a region on the page when one is known.
- **K2** Citations show as numbered chips. Tapping one opens the original page beside the
  document, with the quoted passage highlighted in the transcript, and the region
  outlined on the page image when available.
- **K3** A block built from several sources lists each one.
- **K4** The agent layer refuses a generated block with no citation, unless the agent
  marks it explicitly as general knowledge; those blocks show a visible "not from your
  notes" label.
- **K5** Reverse view on a source page: everything that cites it.
- **K6** Citations survive edits, moves and regeneration. If a cited source is trashed,
  the chip says so instead of breaking.
- **K7** A references list at the end of each document.

K1 to K4 and K6 are built in stage 2 with the block schema; K5 and K7 follow in the
same stage. Supersedes D9 and G4, which described the same idea more loosely.

## L. Request queue

Added 2026-11-15. How she asks for things without running an agent herself.

- **L1** She can leave a request anywhere: on a course, a document or a single block
  ("quiz me on beta blockers", "this card is wrong", "explain this more").
- **L2** A requests screen lists them with a status: waiting, in progress, done, declined.
- **L3** Agents read and claim requests over MCP, do the work, and mark them done with a
  short note of what changed and links to the result.
- **L4** She sees the agent's reply on the request and can reopen it.
- **L5** Quick actions on a block for the common cases: wrong, unclear, more like this,
  make questions from this.
- **L6** (2026-11-30) She can attach files to a request ("here are this week's slides, make a
  study guide"): up to 20 per request, PDF, PowerPoint, Word, OpenDocument or photos, the same
  limits as any upload. In the request dialog, "Attach files" picks several at once, or she drops
  them on the dialog. Each file is a row with its size and upload progress and an X; a failed
  upload says why and offers Retry. The request can be left once every file is uploaded, and
  files alone are enough for "something else" (no words needed). Removing a file, or closing the
  dialog without leaving the request, puts the files she uploaded for it in the trash. Uploads are
  filed under the request's lecture (or the course's Sources section; the inbox for a request on
  the whole library). The request card lists the files; each opens where files open, and one
  later trashed or deleted shows as such. Agents see the files on the request (`requests` list
  and claim, with their fil_ IDs and conversion status) and are told to read them with get_item.

## M. Exam planner

Added 2026-11-15.

- **M1** Each course has exams with a date and the lectures or folders each one covers.
- **M2** Home screen shows upcoming exams with a countdown and how much of the covered
  material she has reviewed.
- **M3** Practice sessions, the missed-questions notebook and the flashcard deck can be
  scoped to an exam.
- **M4** Agents read exams over MCP, so they can build a review schedule backwards from
  the date and target the covered material.
- **M5** Starred exams (2026-12-03): each exam card has a star; starred exams lead their course, a course
  with a starred exam leads the page, and an All / Favorites switch shows only them. Exams have no star on
  the server, so an exam's star is kept in this browser (`notes-starred-exams`), shared with the Practice
  page, and does not follow her to another device. The switch is remembered too (`notes-exams-filter`).

## H. Agent layer (MCP)

- **H1** Remote MCP endpoint with API-key login.
- **H2** Short role instructions on connect, plus an overview tool with the full conventions.
- **H3** Traverse everything: tree, documents, blocks, source pages, concepts, with links to neighbours.
- **H4** Search.
- **H5** Fetch page images, inline or as a download link.
- **H6** Write: create, update, move and trash documents, blocks and concepts, with validation and helpful errors.
- **H7** Request upload links.
- **H8** Inbox workflow: list pending files, claim one, mark it done.
- **H9** Change feed.
- **H10** Agent activity log shown in the app.
- **H11** Plain-text agent guide on the site; `robots.txt` keeps crawlers out.
- **H12** Parity: agents can do what she can, through the same domain functions, except what is hers
  by design (sign-in and account, presentational and per-device state, reviewing, practice, side
  notes, permanent deletion). The capability-by-capability table is in `docs/mcp.md`, "Parity with
  the app"; a new feature gets a row there.

## I. Appearance and devices

- **I1** Light and dark mode, following the device, with a manual switch.
- **I2** Three layouts, all first-class: computer, tablet and phone. Every screen is
  designed for all three, and no feature is finished until it works at each size, in
  both orientations on tablet, by touch and by mouse and keyboard.
- **I3** Installable to the home screen.
- **I4** React Bits components, respecting reduced motion.
- **I5** *Later:* offline reading.
- **I6** Her own order for the phone's bottom tab bar (per account, so it follows her to every
  device). Settings, "Tab bar", has a copy of the bar whose icons she drags left and right, the
  others sliding out of the way, by touch, mouse or pen; the arrow keys and "Move left" and "Move
  right" buttons do the same. What she arranges is a draft: the real bar changes only when she
  presses Save (Cancel and "Reset" change the draft only, and leaving Settings drops
  it). The page slide when she taps a tab follows the order shown. Tablet and computer keep the
  sidebar; the card says so. It is the first of the per-person preferences (`GET` and `PATCH
  /api/me/preferences`), a small settings document that later choices (which optional tabs show)
  join without a new table.

## J. Operations

- **J1** Docker container, routed through the existing Caddyfile at `notes.hannahporras.app`.
- **J2** Storage layout with a guard against a missing drive.
- **J3** Backups and a tested restore, in place before she uses it.
- **J4** Health check and logs.
- **J5** Admin commands: create user, reset password.
- **J6** Export all of her data as one download.

## Proposed build order

1. **Foundation:** A1 to A6, B, C, H1 to H8, J1, J2, J5. An agent can upload, transcribe and file.
2. **Documents:** D, H9, H10. Generated study material she can read and edit.
3. **Practice:** G1 to G8.
4. **Concepts:** F.
5. **Before she gets it:** I, J3, J4, J6, H11.

## N. User guide

Added 2026-11-16.

- **N1** A guide page at `/help` ("Guide"), written for her: what the app is, finals planning with assistants, every screen in plain words, a "what makes this different" band and a list of current limits. Reached from the sidebar and from Settings (the phone's tab bar is full).
- **N2** The same guide as a PDF at `/guide/notes-guide.pdf`, linked by a Download PDF button on the page, and a print layout so the browser's Print is clean too. The words live in `apps/web/src/features/help/content.ts`; `pnpm guide:pdf` regenerates the file.
- **N3** Structure and design (2026-11-16): the thirteen sections are grouped into four parts (Start here, Your material, Study tools, Help and housekeeping), each section opens with its number, part and lead line, and the guide ends with a one-page quick reference of every typing shortcut, formatting mark and key. Nine numbered figures are real screenshots of the app on the pharmacy demo set (`pnpm guide:figures`); on `/help` they open larger to zoom. The page has a sticky contents list grouped by part on a computer, a slim "On this page" bar on a phone or tablet, and both mark the section being read.
- **N4** The PDF is a designed booklet: a cover with the edition, a contents page with page numbers and working links, the showcase as a two-page spread, a full-page opener for each part, each section on a new page with a running head (part and section) and a page number, figures with their captions in the margin, and the quick reference as the last page. Letter, about 2.8 MB.

## O. References

Added 2026-11-16. Details: [references.md](references.md).

- **O1** A References page at `/references`: in the sidebar on tablet and computer; on a phone from
  the library home and Settings (the tab bar is full). Built-in sites come from a registry
  (`REFERENCE_SITES` in `packages/schema`), PharmGuides first: what it is in our words, a search box
  that opens its search in a new tab, tiles for its sections, its therapeutic areas as search chips,
  and the line about checking primary sources. Lexicomp second (UpToDate Lexidrug, added
  2026-11-30): what it is, a note that it needs her school sign-in, a search box ("Search Lexicomp
  by drug name") and an "Open Lexicomp" link.
- **O2** Her saved references: title, address (http or https), note, kind (guideline, calculator,
  chart, article, other), places in her library, pinned. Add, edit, delete (with a confirm), pin,
  filter by kind, course and words. A pasted address fills the title and kind; a PharmGuides or
  Lexicomp address is tagged as from that site. "Where it is used" lists the notes that draw on it.
- **O3** Where she studies: a course, folder, lecture or document page shows the references tied to
  it (a course also those of everything inside it) with "Add a reference here"; a document's bar
  has a References button; a concept page has "Guidelines for ... on PharmGuides", and a drug page
  also "Look up <drug> on Lexicomp (needs your sign-in)" by its generic name; search, quick find,
  the Concepts page and the references filter offer each searchable site under the results
  ("Guidelines on PharmGuides for “...”", "Look up “...” on Lexicomp (drug names; needs your
  sign-in)").
- **O4** Attribution: a block can name the outside references it draws on. They show as their own
  chip ("PharmGuides · DoseDex", opening the page in a new tab), apart from her numbered sources,
  and in their own group in the document's references list. She adds one from the block menu
  ("Add a reference...": a saved reference or a pasted address).
- **O5** Agents: the `references` tool lists the trusted built-in sites and her saved references and
  adds one when she asks; agents check and extend her notes against them, keep her slides first and
  flag disagreements, and label anything from a reference. The app never fetches the sites.
- **O6** The demo set (`pnpm local:seed:pharm`, or `pnpm local:seed:pharm:references` on an existing
  one) saves eight references to guideline organisations' pages and PharmGuides sections, tied to
  the lectures, and adds three agent blocks checked against them.

## P. Sidebars and side notes

Added 2026-11-16. Details: [side-notes.md](side-notes.md).

- **P1** Side notes: her private notes in the margin of a document, like comments in a word
  processor but to herself. Plain text with line breaks, an optional colour, created and changed
  times, done (resolve) and delete with Undo. Stored apart from the document's blocks: writing one
  never edits the document, its review state or its version history, so they work on agent-written
  guides.
- **P2** Resources panel: the slide and page sources and the outside references of each block,
  grouped by section; the section she is reading is open and the entries for the blocks in view are
  highlighted. An entry jumps to its block (and flashes it) or opens the source (the source panel,
  or the outside page in a new tab). Pointing at a block lights up its entries and the other way
  round.
- **P3** Notes panel: each note sits level with its block and moves with it as she scrolls; notes
  that compete for the same height stack, the one she is looking at exactly level and the others
  moving out of its way; a note whose block is on screen but past the panel's edge waits at that
  edge.
- **P4** Writing one: the note button in a block's right margin (on hover on a computer, beside the
  block at the reading line on touch), "Add a side note" in the block menu, `⌘⌥M` / `Ctrl+Alt+M`
  while editing (words selected in the block become the note's quote), and the + of the Notes
  panel (the block she is reading). A block with notes shows a marker with the count, which opens
  them.
- **P5** Two sidebars: Outline, Resources and Side notes are panels she drags by a grip (mouse,
  touch or pen) between and within the sidebars, or moves from the grip's menu (other sidebar, up,
  down, close); a tap on the title folds one; the Panels button shows or hides each sidebar and
  reopens a closed panel; the inner edge drags the width. Remembered per kind of screen. Defaults:
  computer, Outline left and Side notes over Resources right; iPad sideways, Side notes right and
  the Outline folded left; iPad upright, both over the page one at a time; phone, a bottom sheet
  with Outline, Resources and Notes tabs. Sidebars dock only while the page keeps 460 px; the left
  gives way first.
- **P6** One reading position (the block a third of the way down) drives the outline's current
  heading, the Resources panel's section and the Notes panel's +.
- **P7** When blocks change: a note on a deleted block, or on generated content an agent replaced,
  is detached (kept, with the block's last words) until she attaches it to another block or deletes
  it; a note follows its block when it moves; restoring a revision that brings the block back
  attaches it again. Copies of a document start without side notes.
- **P8** Agents read her side notes (the `side_notes` tool: one document, or her open notes
  everywhere) as her remarks on where she is confused or what she wants; they cannot write them.
  Search finds them. The guide has a section on them, and the pharmacy demo set has eleven
  (`pnpm local:seed:pharm:sidenotes`).

## Q. Calendar

Added 2026-11-17 at Alex's request. `/calendar`, in the sidebar and the phone's tab bar.

- A month grid, Sunday first, with Today, previous and next. Each exam shows on its date (a dot on
  a phone, its title from tablet width up).
- A day she studied is tinted in three steps and marked with a pen. Studying is a graded practice
  answer or a block she added or changed in a document herself; an agent's writing is not counted.
- Picking a day lists its exams and what she did: questions answered, share correct, minutes
  (each answer capped at five minutes), the lectures the questions belong to, and the notes she
  wrote in, each a link.
- Three figures above: next exam, study streak (days in a row, today not yet studied does not break
  it), days studied in the month shown. "Coming up" lists exams in the next 60 days.
- Server: `GET /api/calendar?from=YYYY-MM-DD&to=YYYY-MM-DD&utcOffsetMinutes=N`, at most 62 days,
  any sign-in, read-only. Days are her local days, sorted with the offset the app sends.
- Not built: lecture dates on the calendar, reminders, planning study for a future day.

## R. Added on 2026-11-17 (local until Alex says to commit)

- **Colours:** Project-LucidIndex's neutrals with the University of Kansas blue (`#0051ba`) as the
  accent. Pill art stays.
- **Shell:** the search fills the header; one control size; each sidebar's toggle lives in that
  sidebar's header while open and in the top bar while closed; sidebars slide; every sidebar's inner
  edge drags to resize (remembered per browser, double-click to reset). Pages slide forward when
  something is opened and back on a back arrow or the browser's Back.
- **Background:** her own photos behind the pages (Settings, Background), up to 50 per account
  (`BACKGROUND_MAX_PHOTOS`), `background_photos` table (migration `0920`, which carried the one
  picture from `user_backgrounds` over as her first photo), `/api/me/backgrounds`. She picks several
  at once; each is shrunk in the browser to 2560px and sent on its own, with a progress bar, so one
  failure does not lose the rest. Thumbnails with a remove button each, a count ("12 of 50") and
  "Remove all" (asks first). With two or more they take turns in a shuffled order
  (`features/preferences/shuffle.ts`: every photo once before any comes back, never the same one twice
  in a row, also across a reshuffle; where she is in the pass is kept per browser). "Change every":
  each time she opens the app, 30 s, 1 min, 5 min (the default), 15 min or 1 hour, saved on her
  account as the preference `backgroundInterval`. The next photo is loaded first, then fades in over
  about a second (at once with reduced motion); the timer stops while the tab is hidden; only the
  photo on screen and the next one are held.
- **Practice:** every control on the question screen is one size; the bar, the question and the foot
  share one column. Focus aids (text size, extra spacing, reading ruler, just the question, read
  aloud), remembered per device. "How many" and Start are one solid bar.
- **Library:** whole-page drag and drop for uploads on the library home, the Inbox and every page
  that takes files; files drop onto folder rows; breadcrumbs are drop targets, to drag things out
  of a folder; folders nest as deep as she likes (`MAX_FOLDER_DEPTH` is a backstop of 50); a section
  can be marked as a favourite; Recently Opened shows six.
- **Documents:** the right side of the bar is one grouped toolbar with one control size; sidebars
  slide and their panels fold with an ease.
- **Concepts:** the neighbourhood graph draws concept cards with type icons and curved, coloured
  links, with zoom buttons and draggable cards.
- **Guide page:** links glide to their section; the contents marker slides.
- **Letter:** the heart beside Sign out (and at the foot of Settings on a phone) opens Alex's
  handwritten note to Hannah with a letter-opening animation.
- **Fixes:** dialog, sheet and confirm footers keep their bottom padding (the safe-area class had
  replaced it); the sign-in page keeps its top and bottom spacing; the Requests page no longer
  repeats the "agents pick these up" note.
- **Spelling:** American throughout what she sees (practice, color, favorites, summarize). Code
  names keep their spelling: the `favourite` and `colour` fields, the `cancelled` status, the
  `summarise` request kind, the `counselling_point` concept type and the agent tool descriptions
  are unchanged. The script is not kept in the repo; new wording is simply written in American.
- **Read and Edit:** the document bar has a Read / Edit switch (`mode-read`, `mode-toggle`),
  remembered per device under `notes-doc-mode`.
- **Panel heights:** a line between panels stacked in a document sidebar drags to share the height
  (`sizes` in the dock state); the aligned side notes are placed from the page, so they do not move.
- **Lecture header and panel headers:** the lecture page's actions are one grouped bar; a panel's
  header reads fold arrow, name, plus, and the grip at the far right.
- **Tooltips:** every icon-only button names itself with the Warm Tooltip (hover, focus, long
  press). See `docs/design.md` and `docs/react-bits.md`.

## S. Saved instructions and the tour (2026-11-21, local until Alex says to commit)

- **Saved instructions.** Her standing rules for work she asks agents for. Settings, "Instructions
  for agents": add, edit, delete (at most 30; name 80 characters, body 4,000). They are part of her
  preferences document (`instructions` in `/api/me/preferences`), so they follow the account.
- **On a request.** The request dialog has an Instructions dropdown. The chosen instruction's title
  and body are copied onto the request (`instructions`, column added by
  `0720_request_instructions.sql`), so a later edit or delete never changes an older request. With
  an instruction chosen, kind "other" needs no message. The request card shows it; the agent tool
  `requests` returns it on each item, names it in the summary line and tells agents to follow it.
- **The tour.** `features/tour`: ten stops (welcome, Library, Quick find, Inbox, Practice, Calendar,
  Concepts, Requests, Settings, the guide). The page dims, a spotlight glides to the navigation item
  for the stop (sidebar or tab bar; the page title where there is neither), and a card explains it.
  Next, Back, the arrow keys; Skip at the bottom right or Escape ends it.
- **When it runs.** By itself the first time an account signs in (`tourSeen` in preferences, set
  when it is finished or skipped). From "Take the tour" at the top of the guide and at its end. It
  never starts by itself under browser automation (`navigator.webdriver`), so the test suites are
  not covered by it.

## T. Keyboard shortcuts (2026-11-22, local until Alex says to commit)

- **One registry.** `apps/web/src/features/hotkeys/registry.ts` lists every app-level key as data
  (id, keys, label, group, where it works). The "?" overlay, the guide's Keyboard shortcuts
  section, the PDF, the badges and the listener all read it, so they cannot drift. Keys are chords
  (`mod+k`, `shift+t`, `alt+o`, `?`) or two-key pairs (`g l`; the listener supports them, no hotkey uses one since 2026-11-22).
- **One listener.** `HotkeyProvider` (in `AppShell`) adds one window keydown listener. A screen
  gives a key its action with `useHotkey(id, handler, { enabled })` while it is mounted, so a key
  works only where its button is; when two screens register the same id (the app's "Ask an agent"
  and a library page's), the later one wins until it leaves. Single keys, pairs and the Go to keys (`outsideText`) never fire while
  she types (inputs, textareas, selects, editable blocks) or while a dialog or menu is open;
  Command/Ctrl combinations do. Pairs wait 1.2 seconds for the second key. Off on the phone layout.
  A handled key stops later window listeners, so the practice player does not act on
  it too.
- **What has keys.** Go to (Command or Ctrl and a letter, Alex's choice on 2026-11-22 over the browser's own use of those keys; Trash is D and Guide is G because T and H never reach a page; Command and C with words selected stays a copy: Library, Practice, Calendar, Search, Inbox, Settings,
  Requests, Concepts, References, Activity, Guide, Trash, back); App (quick find, sidebar, details
  panel, ask an agent, upload, "?", the tour, new term); Library pages (new course, folder, lecture,
  document, favorite, rename, move, open the page, practice this) and the library home (expand and
  collapse all, fold Recently Opened and Favorites); Document (Read or Edit, resources, side notes,
  version history, full screen `F`); Source file (pages, zoom, fit, full screen, download); Practice (start, skip,
  focus aids); Calendar (months, today); Requests (new, the six filters); References (save one).
- **Keys the screens read themselves.** The editor's keys (`Alt+O`, `⌘⌥M`, `Alt+↓`,
  `⌘⇧Enter`, Escape to leave full screen), the practice player's (answers by number or letter, Enter, Escape, Space, 1 to 4 on a
  flashcard), the tree's (arrows, F2, Delete) and the viewer's Escape are listed in the registry as
  `selfHandled`, so the overlay and guide show them; their code is unchanged. The editor's text keys
  stay on its own Keyboard card.
- **No key** for anything destructive or hard to undo: move to trash from a page, delete forever,
  empty the trash, sign out, discard or leave a practice session, cancel a request, delete a side
  note or a reference.
- **Badges.** `<Kbd hotkey="id" />` draws the quick-find bar's key badge at the trailing edge of a
  labeled button, a sidebar link or a section heading; it is `aria-hidden`, and the control gets
  `aria-keyshortcuts`. Icon-only buttons and action-bar buttons show the key in their tooltip; menu
  rows show it at the end. Nothing shows off the computer layout, for a key that does nothing on
  the screen, or when she turns badges off.
- **The setting.** Settings, "Keyboard shortcuts": "Show keyboard shortcut badges" (preference
  `shortcutBadges`, default on; only "off" is stored) and "Show all shortcuts". The keys work either
  way.
- **The guide.** A "Keyboard shortcuts" section (part four) is written from the registry, one table
  per group; the quick reference's computer keys come from it too.

## U. The top bar, open tabs, home page and full screen for a cited page (2026-11-24)

- **The top bar** (tablet and computer) runs the whole width; both sidebars start under it. Left: the app's
  mark, a button that goes to her home page. Then one bar in the document toolbar's look: the sidebar toggle
  at its left end, the search, her open tabs, the plus for a new tab, and at its right end (library, on a
  computer) the details panel's toggle. With one tab the search is a wide field; from two tabs on it is a
  magnifier icon and the tabs take the room.
- **Open tabs** (not on a phone). Each tab remembers its page and where it was scrolled, and is named after
  the page's heading. Tabs share the bar's width (up to 24rem each, never under 9rem) and scroll sideways
  past that; inactive tabs have the lighter gray fill. Command or Control and a click (or the middle
  button) on a link to a page of the app opens it in a tab behind the current page. Keys: `alt+t` new,
  `alt+w` close, `alt+]` next, `alt+[` previous (the browser keeps Command T and W, and the registry refuses
  Option and the arrows). Kept per account in the browser; the limit is 12. Not built: dragging to reorder.
  Code: `apps/web/src/features/tabs`.
- **Home page** (Settings, "Home page"): where the mark leads, one of Library, Practice, Calendar, Inbox,
  Concepts, References, Requests, Activity. A preference on the account (`homePage`, default library; only a
  non-default value is stored).
- **Sidebars slide with a transform.** The room they take changes in one step and the sidebar slides and
  fades; the width is no longer animated, which laid the page out again on every frame.
- **Full screen for a cited page.** In a document's source panel, Reset zoom has a reset arrow and a Full
  screen button (the frame icon) opens the page over the whole window; Escape or the button closes it. Side
  panel only. The panel's header is as tall as the document bar beside it.
- **Even bars.** Every button in the lecture's action bar is 32px with no edge of its own (Ask was 36px with
  a border), and the app bar, the lecture bar and the document toolbar share one right inset (8px).
- The guide covers the top bar, tabs and the home page; its key tables come from the registry.

## V. The file page's one bar, folding cards and viewer changes (2026-11-24, on main, not deployed)

- **The file page** has one full-width bar under the file's name, in groups: Ask an agent, Download original,
  the transcript's Mark as reviewed (or Take back review) and History, and at the right end the pager
  (previous, "Page N of M", next). The separate Previous / Next row is gone. On a phone the review and
  history buttons stay under the transcript. Transcript, Text from the file and Speaker notes are titled
  cards that slide open and closed (`components/ui/collapse.tsx`); the browser's plain dropdowns are gone.
- **Full screen on the file page** has an arrow at each side to change page and the page number at the
  bottom (tablet and computer). The Fit page button and its `0` key are removed; a double-click or zooming
  out returns to the whole page.
- **A cited page beside a document** has a button at its bottom left that opens the whole file at that
  page, quote marked, in a new tab of the app (`features/tabs/openInTab.ts`; on a phone it goes there).
- **Resources** groups slide open and closed over 300ms, the arrow turns at the same pace and the list
  glides to the current group. A group's badge shows only its number of sources.
- The guide has a new part, "Looking at a file", and its PDF was rebuilt. The guide's screenshots were not
  retaken: `pnpm guide:figures` needs its own instance with the pharmacy demo set.

## W. Notifications (2026-11-28, server built; the screen is being built beside it)

Details: [notifications.md](notifications.md).

- **W1** Whoever looks after the app, or an agent with a write key, leaves her a short notification
  (title, optional text, optional link to a page of the app). It shows as a card in the corner until she
  closes it; closed ones stay in a list behind the notifications button; "Clear all" empties the list.
- **W2** Ways to leave one: the MCP tool `notifications`, `POST /api/notifications`, and the admin
  command `notify` (one user or all). She cannot reply, and an API key cannot close or clear.
