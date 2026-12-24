# Agent Handoff

This is `form-cme`, a standalone registration/check-in app split from the
original quiz project. Do not reintroduce game routes or game dependencies.

## Stack

- Next.js 16, React 19, TypeScript
- Supabase Auth, Postgres, Realtime, Storage
- Resend for check-in emails
- Framer Motion and Tailwind CSS 4
- Face recognition models in `public/models`

## Commands

Run from `form-cme/`.

```bash
npm run dev
npm run build
npm run lint
```

## Git

After every completed change, commit and push to `origin/main` so Vercel
deploys automatically. Stage only the files related to the change; never commit
secrets (`.env.local` stays ignored).

## OCR (đọc chữ trong ảnh)

`scripts/ocr.ps1` dùng Tesseract (đã cài ở `C:\Program Files\Tesseract-OCR`,
gói tiếng Việt ở `%LOCALAPPDATA%\tesseract-oss\tessdata`) để đọc chữ từ ảnh
chụp màn hình. Model không nhận ảnh trực tiếp, nên OCR là cách đọc nội dung ảnh.

```powershell
powershell -ExecutionPolicy Bypass -File scripts/ocr.ps1 <file-hoặc-thư-mục> [vie+eng]
```

## Environment

This app is intended for its own Vercel, Supabase, and Resend projects.

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only; email templates, events,
  campaigns, permissions user list)
- `RESEND_API_KEY`
- `RESEND_FROM` (optional)
- `RESEND_WEBHOOK_SECRET` (optional; verifies Resend delivery webhooks)
- `EMAIL_PROVIDER` (optional; `resend` default or `smtp`)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_SECURE`,
  `SMTP_FROM` (when `EMAIL_PROVIDER=smtp`)
- `MAIL_MERGE_ENCRYPTION_KEY` (optional stable secret for standalone SMTP
  passwords and private Resend keys; defaults to the server-only service-role key.
  Changing the selected encryption key requires re-entering saved credentials.)
- `CRON_SECRET` (optional; protects `/api/cron/email-campaigns`)
- `SUPABASE_DB_URL` (optional after setup; needed by `/admin/permissions` to
  bootstrap role tables and policies from the UI)

## Routes

- `/` marketing landing page (I-solution Manager); app entry stays at
  `/admin`, `/login`, `/signup`
- `/admin` dashboard
- `/admin/forms` form list
- `/admin/forms/[id]` form editor
- `/admin/permissions` role management
- `/s/[id]` public registration form
- `/attendees/[surveyId]` attendee/check-in dashboard
- `/scan/[surveyId]` QR scanner
- `/face-checkin/[surveyId]` VIP face check-in
- `/checkin/[id]` QR confirmation page

## Attendance sessions (conference / gala)

- QR scanner camera controls (`/scan/[surveyId]`) use `useQrCamera`: enumerate
  devices after permission, select an explicit device ID, and verify the opened
  stream instead of assuming `facingMode` preferences were honored. **Đổi trước/sau**
  chooses the opposite camera when identified; **Camera đang dùng** also supports
  USB/multiple lenses. **Lật hình** mirrors only the preview. Camera transitions
  are serialized, release the previous device, restore the working camera on
  failure, and offer a retry (including permission errors). Confirmation/welcome
  pauses scanning; resume preserves and rechecks the selected camera. Unmount
  releases tracks. Single-camera devices show a notice and disable switching.
  Regression: `node scripts/test-scan-camera-ui.cjs` (port 3107, CHECKIN_TEST_DEPS
  for Playwright, optional PLAYWRIGHT_CHANNEL=msedge). Synthetic front/back/USB
  streams test ignored facing preferences, device IDs, mirror independence,
  failure/retry, single camera, permission denial, cleanup and actual QR decoding
  on portrait/landscape/desktop. All APIs are mocked; no real records or mail.
  The preview's upper-right **Toàn màn hình** button expands the whole scanner
  (including camera controls and confirmation dialogs), hides the theme header/
  footer, and enlarges the preview. It uses element Fullscreen API (plus WebKit)
  with an in-page expanded fallback when unavailable/rejected. Button/Escape,
  browser fullscreen changes and route cleanup restore normal mode without
  restarting the camera. The same UI suite covers native/fallback fullscreen,
  Escape, camera switching/QR decoding while expanded and cleanup on navigation.

- In `/admin/forms/[id]`, Check-in tab → enable “Điểm danh theo buổi” →
  “Tạo mẫu Hội thảo + Gala”. This adds a required three-option question and two
  sessions. Set each venue and optional opening/closing time (Vietnam time), save.
- Sessions are shared in `surveys.checkin_theme.sessionConfig`; IDs remain stable
  when display names or venues change. `questionId` links to the choice question;
  each session's `optionIndexes` controls eligibility. Missing answers fail closed.
- One registration and `/checkin/[responseId]` QR covers all eligible sessions.
  `/attendees/[surveyId]` provides attendance-group/session filters, counts, CSV,
  manual check-in, and `/scan/[surveyId]?session=<stable-id>` / VIP Face links.
  Each session uses its own venue. Optional `checkHall: true` also checks the
  attendee's assigned `hall` against the operator's selected hall; omitted/false
  keeps the shared-venue behavior (e.g. Gala accepts guests from A and B).
- `/api/checkin/[surveyId]` accepts preview/checkin/undo with PIN (if configured)
  or writable admin authentication. `record_session_checkin` validates eligibility,
  payment, and server time, then atomically updates `session_checkins` and logs.
  Opening is inclusive, closing exclusive; duplicates keep their first timestamp.
  Undo works after eligibility/window changes. Managed forms require a session.
- Existing forms without `sessionConfig` keep the old sessions and hall behavior.
  The migration does not rewrite registrations or general check-in flags. Reports
  derive one arrival per person from independent session timestamps. Once guests
  register, the save API rejects reordering/deleting the attendance question options.
- Existing installations: run `supabase/checkin-sessions.sql` once (re-runnable).
  Fresh installations have the same functions/guard in `supabase/schema.sql`.
  `SUPABASE_SERVICE_ROLE_KEY` is required for the new check-in API.
- Regression: `node --test scripts/test-checkin-sessions.cjs`; optional real
  PostgreSQL/React checks are documented at the top of that script.

- General (non-session) check-in also goes through `/api/checkin/[surveyId]`
  with `mode: "general"` (QR scan, manual/bulk on the attendee list, VIP Face).
  The server checks PIN/admin like session mode, refuses unpaid registrations,
  uses server time, keeps the first `checked_in_at` (update only where
  `checked_in = false`), writes the log and returns an error instead of a false
  welcome when the write fails. Forms with `sessionConfig` get `session_required`.
  Bulk accepts up to 150 ids per request (client chunks). Already-checked-in
  guests show no re-confirm button except at a per-hall counter, which still logs
  the hall entry. Regression: `node --test scripts/test-checkin-sessions.cjs`.
- The scanner handles one lookup at a time (a second code never replaces an open
  confirmation), reports lookup/network errors separately from unknown codes,
  only accepts full `/checkin/<uuid>` links, and pages session counters by id
  (500/page, every 15s, paused while the tab is hidden) instead of hitting the
  1,000-row API cap.
- Public registration with an email that already registered no longer shows the
  existing registration's QR (an entry credential) and never attaches the new
  browser's face to it; the screen points to the registered mailbox/organizers.

### Excel attendance / CME and one QR

- Form editor Check-in tab can add the optional “Đăng ký cấp CME” Có/Không
  question. This is registration intent, not certification eligibility.
- Attendee import reads XLSX/CSV and shows all question columns. Named columns
  match form questions; a separate mapping panel can map each session to a
  Có/Không/Yes/No/1/0/x/✓ column or an explicit batch-wide Có/Không value.
  Every session needs a decision in this mode. Blank/unknown flags, impossible
  combinations and conflicting program columns are invalid, never auto-granted.
  The mapping produces the existing attendance-question answer; no second
  registration or QR is created. CME maps independently to a form question.
- Attendee import defaults to the first visible Excel sheet and lets operators
  select any sheet (hidden sheets are labeled) and the physical header row.
  Formatting-only trailing rows/columns are ignored; internal blank rows and
  original row/column coordinates are preserved. Changing the source resets
  mappings and preview edits. Generic per-question mappings and an Email-for-QR
  selector distinguish duplicate headers by Excel column letters. Ambiguous
  automatic matches need explicit mapping or operator review of the current
  preview; a selected blank email never falls back to another contact's column.
  The Import button follows valid-row readiness. Pending mappings or duplicate
  header warnings open a review before importing the existing preview, preserving
  manual edits instead of forcing a file reread. Cancel writes nothing. Required
  fields, choices, session rights, halls and latest email duplicates are still
  validated before insertion. Unmapped columns remain visible.
  Regression: `node scripts/test-attendance-sheets-ui.cjs` with the same port and
  Playwright setup as attendance UI tests. Unit tests optionally compare a local
  source workbook via `ATTENDANCE_SOURCE_XLSX`; fixture data stays outside Git.
- Invalid choices, missing attendance, missing required assigned halls and
  duplicate emails are checked; editing/deleting a row revalidates the preview.
  Reapplying mappings rereads the source file and replaces preview edits.
  Unmapped headers are visible. Import adds new registrations; it does not update
  an existing record with the same email.
- QR confirmation shows assigned hall when the form has a hall-selector field,
  every session's registration/check-in status and decoded choice answers
  including CME. Identity fields always precede other details: full name, academic
  title/degree, role, job title, independently of form/answer order. The QR welcome
  screen uses the labeled full name and these nonempty identity details, and only
  shows an assigned hall for forms with a hall selector (not the session venue).
  Denied guests still show
  details without a confirm button. Excel (.xlsx) and CSV export include assigned
  hall, question answers and separate eligibility/check-in columns per session.
- A session's venue is separate from assigned hall. Enable its hall check only
  where needed; existing configs remain unchanged. New conference presets enable
  it when the form already has a hall-selector question. QR/Face choose a hall;
  attendee list links preserve the selected hall. The assigned-hall list filter
  and statistics use each attendee's hall, not the session venue.
- `record_session_checkin` has a six-argument variant (`p_hall`) with atomic hall
  validation under the response lock. Five-argument callers use a wrapper with
  the same checks. Missing/wrong halls fail closed; manual check-in without an
  explicit hall uses the attendee's assigned hall. Undo stays available after
  hall/eligibility changes. Both RPCs are service-role only.
- Existing projects must rerun `supabase/checkin-sessions.sql`, or run
  `node scripts/setup-checkin-sessions.cjs` with `SUPABASE_DB_URL` before deploying.
  Optional `CHECKIN_DB_POOLER_HOST` supplies a known session-pooler host.
  The form-save API probes the new overload before enabling `checkHall` and
  refuses the save if unavailable. Existing configs use the five-argument RPC
  until hall checks are enabled, so pending migration does not stop old sessions.
- Regression: `node --test scripts/test-attendance-import.cjs
  scripts/test-checkin-sessions.cjs`. With the optional CHECKIN_TEST_DEPS directory
  containing PGlite/React/Playwright, all SQL/React checks run. For browser checks,
  start the app on port 3107 and run `node scripts/test-attendance-ui.cjs` (optional
  `PLAYWRIGHT_CHANNEL=msedge`). It imports/exports XLSX, decodes QR from a synthetic
  camera on mobile/desktop, and uses mocked APIs only; no real emails or records.

- Check-in emails recognize normalized name labels including “Họ và tên”,
  “Họ tên” and “Full name”; saved registration names override caller guesses.
  An empty explicit name never falls back to an academic title or address.
  Regression: `node --test scripts/test-checkin-email-name.cjs` uses the real
  email renderer with mocked providers; it never sends a real message.

- Attendee lists, detail fields and check-in displays prioritize full name,
  academic degree, role, then job title independently of form question order.
  List names fall back to email, phone, another visible answer, then response ID.
  Assigned hall UI appears only when the form declares a hall-selector question.
  Regression: `node scripts/test-attendees-display-ui.cjs` (port 3107, same
  Playwright setup as attendance tests; mocked data, no writes or email).

- Attendee lists use `src/lib/attendee-sync.ts`: INSERT/UPDATE/DELETE events
  patch rows locally in 100ms batches instead of rereading every 5 seconds or
  on every event. Full snapshots reconcile missed events (including filtered
  DELETE limitations) every 60s while subscribed, or every 30s after connection
  / read failures. Hidden/offline tabs suspend reads and remove their channel;
  returning online/visible or rejoining immediately reconciles. Reads are
  serialized, abortable and page by stable ID in 500-row batches; errors retain
  the previous complete list, and events received during a read are replayed.
  Halls/session keys derive from the current rows. No SQL migration is needed.
  Regression: `node --test scripts/test-attendee-sync.cjs` (mocked browser/time
  and Supabase); `node scripts/test-attendee-sync-ui.cjs` uses port 3107 and the
  same Playwright setup as attendance tests, with REST and WebSockets mocked.
  It verifies live inserts/check-ins/deletes, request counts, hidden/returning
  tabs and desktop/mobile. No real records, connections or emails are used.

- Adding a guest or adding/changing their email in the attendee list only saves
  registration data; it never automatically sends a QR email. Operators send
  explicitly with **Gửi lại QR** or the existing bulk actions. Save failures keep
  the edit open for retry. Public registration confirmation remains unchanged.
  Regression: `node scripts/test-attendees-display-ui.cjs` also checks add/change,
  save/reload without sending, failed saves and an explicit send to the new email;
  every database write and email request is mocked.

- Registration deletion is temporarily disabled on `/attendees/[surveyId]` via
  `ATTENDEE_DELETION_ENABLED = false` in that page. The single-guest detail and
  bulk-delete buttons are hidden, and both handlers return before confirming or
  writing. Set this single flag back to true to restore the existing behavior.
  This is a page-level pause; existing database policies are unchanged. Removing
  unsaved rows from the import preview and undoing check-in remain available.
  `test-attendees-display-ui.cjs` checks the detail, select-all toolbar and absence
  of DELETE requests on desktop/mobile alongside existing add/edit/send checks.

- Form Report exports default to **Người đã check-in**; **Toàn bộ danh sách đang
  lọc** explicitly includes pending registrations. Both Excel/CSV respect the
  current search, check-in and assigned-hall filters. Every download rereads saved
  form metadata and all response pages (500 rows by stable ID); a failed read or
  empty scope never falls back to the whole list or produces a partial file.
  Managed-session arrivals count once per guest. Columns contain the actual form
  questions plus STT/registration/check-in metadata and configured session details.
  Email/hall are not invented or duplicated; payment fields appear only when
  `payment_config.enabled` is true. Choice answers use labels; phone numbers stay
  text, and face/signature fields export presence only. ExcelJS is loaded only on
  an Excel download and writes styled/wrapped headers, alternating rows, bounded
  column widths, frozen header/STT, filters and landscape print settings. CSV stays
  UTF-8 with BOM, quoted fields and formula-safe text. No SQL migration.
  Regression: `node --test scripts/test-report-export.cjs`; browser downloads:
  `node scripts/test-report-export-ui.cjs` (port 3107, CHECKIN_TEST_DEPS for
  Playwright, optional PLAYWRIGHT_CHANNEL=msedge). Synthetic data/mock auth and
  APIs only; tests read actual XLSX/CSV, fresh settings/check-ins, session/hall
  filters, formatting, 1,201 registrations, partial failures and desktop/mobile.

- Editor sortable question cards must remain direct children of the question
  list: `restrictToParentElement` otherwise locks dragging inside a card wrapper.
  CME scroll/focus uses the same sortable root. Regression: start on port 3109,
  run `node scripts/test-editor-reorder-ui.cjs` with `CHECKIN_TEST_DEPS` pointing
  to Playwright (optional `PLAYWRIGHT_CHANNEL=msedge`). Mouse/touch, keyboard,
  CME focus and save/reload use mocked APIs and preserve question IDs.

- Editor Giao diện → Branding mã QR → “Khôi phục QR trắng đen” replaces the
  full branding with explicit black modules/accent, white background, square
  cells and no logo; save applies it to the form. Unconfigured QR uses the same
  `DEFAULT_QR_BRANDING` for previews, check-in, badges and generated email PNGs.
  The QR style version changes image URLs to invalidate old cached artwork.
  A missing logo must not paint a blank box over modules. Previously delivered
  inline email images need resending to change their appearance. Regression:
  `node --test scripts/test-qr-defaults.cjs`; browser reset/save/reload and real
  SVG/PNG decoding: `node scripts/test-qr-ui.cjs` (port 3109, CHECKIN_TEST_DEPS
  for Playwright, optional PLAYWRIGHT_CHANNEL=msedge; mocked auth/data, no mail).
- Attendees “QR ZIP” rereads the form's saved branding and question metadata at
  export time, then downloads the shared `/api/qr` PNG output; it must never
  apply a hardcoded client-side logo. Each PNG filename prefers a labeled full
  name, then the full email address, phone, another visible answered field, and
  finally the response ID. Uploads/signatures/face data are excluded. Safe Unicode
  filenames use case-insensitive unique suffixes, including suffix-shaped names.
  A failed settings/image read aborts export instead of guessing a QR style.
  Regression: `node --test scripts/test-qr-export.cjs`; `node scripts/test-qr-zip-ui.cjs`
  uses the same port/Playwright setup, mocked records and actual PNG decoding at
  the camera's 400px scan resolution. No real registrations or email are sent.

## Multi-page invitation PDF

- `/admin/forms/[id]/pdf` preserves the uploaded original PDF (up to 10MB / 100
  pages) in `survey-uploads`. **Trang đang chỉnh sửa** selects an independent
  page layout (e.g. QR on page 1, name on page 2); each option shows its field
  count. Switching pages preserves all layouts. ZIP export
  and email stamp every configured page in one PDF, preserving untouched pages,
  page sizes, rotations and original content. Limits: 40 fields/page, 400 total.
- `EmailOverlay.pdf` stores `{url, name, page, pageCount, pages?}` in existing JSON.
  Top-level overlay fields are authoritative for the active page; `pages` stores
  the other page layouts and previews. Legacy single-page PDF templates retain
  fields on their saved page without a data rewrite. Export loads/saves the PDF
  once and renders each field layer sequentially. Already exported PDFs and sent
  emails are unaffected. Replacing a PDF retains layouts by page number, refreshes
  previews, and rejects fewer pages if that would discard populated layouts.
  No SQL migration is needed. Old image-only templates still export one page;
  re-upload the original PDF to recover pages never stored by the old uploader.
  PDF upload uses the document MIME policy in `supabase/email-attachments.sql`.
- Field positions, box sizes and font settings autosave to the form's existing
  `pdf_template` JSON one second after edits stop. **Lưu vị trí** beside the
  canvas also saves immediately through the existing authenticated save API.
  Visible pending/saving/saved/error states distinguish persistence; failed saves
  retain the layout for retry, and unload warns while a layout is unsaved.
  Autosave writes are serialized, queuing edits made during an in-flight save;
  initial loading never triggers a write. Autosave omits `pdf_attach_email` so
  the email attachment toggle still requires an explicit save. Other page layouts
  remain intact. No SQL migration is required.
- **Lưu / nạp bố cục dùng lại** in the shared overlay editor saves a named
  invitation copy through the existing authenticated `/api/admin/email-templates`
  API and `email_templates` table. It appears in Kho template and can be loaded
  in another form/email/campaign, independently of saving the current letter.
  **Chỉ lấy vị trí** keeps the current assets and copies field coordinates/style
  (font size scales with preview width); PDF layouts map by page number, clearing
  old fields across those pages and rejecting targets with insufficient pages.
  Image/single-page layouts apply to the current page. **Mở cả mẫu thiệp** copies
  the saved background/original PDF and all page layouts into the editor, including
  an empty editor. Replacing populated fields requires confirmation. Saved sources
  are never edited, and loaded fields get new IDs. Mail merge also lists cards from
  its existing owner-scoped campaign list; loading a card copies no recipients,
  sender credentials or delivery state. Unknown field tokens are flagged; change
  **Trường dữ liệu** on an individual box to remap without dragging it again.
  No new table/migration. Regression: `node --test scripts/test-overlay-layouts.cjs`,
  plus invitation/mail-merge UI suites for named save/reload, cancel/apply, saved
  campaign reuse, independent empty-editor loading and mobile.
- Upload/switch failures retain the current template. Saving/exporting is disabled
  while preview generation is in progress. Missing/corrupt originals fail export
  and email rather than silently sending a one-page or missing attachment.
- PDF exports and attachments share `invite-pdf-vector.ts`: text is selectable
  vector text with subset-embedded TTF/OTF fonts (including Vietnamese and uploaded
  fonts); QR uses vector rectangles. Saved field coordinates, per-page layouts,
  alignments and font settings are reused. Fonts load once per ZIP batch; uploaded
  fonts use existing signed URLs/server font storage. Missing fonts/glyphs fail
  export instead of silently substituting a different font or broken characters.
  Legacy image backgrounds remain images, but new text/QR over them is vector.
  JPG/email inline previews remain raster. No migration or re-upload is required
  for this quality upgrade; download a new PDF to benefit. Existing exported
  files, sent messages and registration data remain unchanged.
- **Chọn người nhận để xuất PDF** supports individual PDF downloads and ZIPs of
  the current filter or explicitly selected registrations. Filter by school/unit
  (auto-selected when recognized), any visible answer field or import batch;
  search ignores Vietnamese accents. Choice values display their option labels.
  Select-all includes every filtered result across the 25-row pages. Selections
  persist across filters, with an explicit scope/count and notice for hidden
  selections; clearing the last selected row never falls back to the full list.
  Filters and selection affect downloads only. Recipient reads page through
  Supabase in 500-row batches and disable export on any read failure, avoiding
  silently incomplete school/batch groups. No SQL migration is required.
- Regression: `node --test scripts/test-invite-pdf.cjs scripts/test-checkin-email-name.cjs`.
  `node scripts/test-invite-pdf-ui.cjs` uses port 3001 (`INVITE_PDF_E2E_BASE` override),
  `MAIL_MERGE_UI_DEPS` and optional `PLAYWRIGHT_CHANNEL=msedge`. All records/uploads
  are mocked; real PDF render checks compare untouched pages and rotated/cropped
  placement, selectable Vietnamese text, 400% rendering and vector QR decoding
  at all four page rotations, individual/group/selected ZIP contents, search,
  pagination, failed recipient reads, drag/resize/font autosave, queued edits and
  save-error retry. No real email or storage writes.

## Invitation / QR email delivery

- `sendCheckinEmail`: an admin's explicit `to` wins over the stored address;
  registrations without a valid email fail early with a clear status. Starting a
  new attempt (`pending`) clears `email_delivered_at/opened_at/bounced_at` and
  `email_last_event`, so an old bounce no longer labels a corrected resend.
- Template attachments that cannot be downloaded, exceed 10MB/file (same as the
  editor) or 20MB total fail the email with the file name instead of silently
  sending without them. Merge values are inserted literally (`$&`, `$'` in an
  answer no longer corrupt the HTML). Combined overlay+blocks emails place the
  invitation image inside `<body>`.
- Resend requests carry an `Idempotency-Key` reused by the single retry, a 12s
  timeout per attempt and omit an empty `reply_to`.
- Form email save keeps an SMTP account chosen by another admin when it is
  unchanged; email/PDF saves report 404 when no form row was updated.
- `/api/cron/email-campaigns` claims a scheduled campaign before creating jobs
  (overlapping runs cannot double-send), pages recipients by id, claims each job
  via `attempts`, stops starting sends after ~40s, skips jobs of cancelled
  campaigns and never relabels a cancelled campaign as sent.
- The Resend webhook rejects signatures older than 5 minutes and invalid JSON.
- Attendee list: badge printing escapes registrant text, CSV export neutralizes
  formula cells, manual guests store `email`/`hall` columns, bulk QR emails
  refresh the access token per message and authorization/cooldown refusals
  (`expired`, `too_soon`) do not mark the email as failed.

## Standalone Resend / SMTP mail merge

- `/admin/tools/mail-merge`: import Excel/CSV or paste a tab/comma/semicolon
  separated list. The first row supplies column names; Excel defaults to the
  first visible sheet and preserves formatted cell text. **Sheet Excel** can
  switch to any sheet (hidden sheets are labeled), with confirmation before
  replacing the current list/manual cell edits. Empty/invalid sheets retain the
  current data and allow another selection. Switching preserves mail/card/sender
  settings and requires saving before sending. CSV/paste/new or reopened campaigns
  clear the local sheet selector. Up to 5,000 recipients / 60 columns.
- Select the email column. Other columns become insertion fields such as
  `{{ho_ten}}`, `{{truong}}`; duplicate column labels receive unique keys.
  Compose headings, paragraphs, images, buttons or dividers, then preview each
  row, select Resend or a private SMTP account, verify and send a test.
- **Cách gửi thư → Kênh gửi thư** defaults to Resend for new campaigns, with
  `bantochuc@dangkyhoithao.online` as the suggested sender. Saved campaigns keep
  their explicit sender until edited. Resend can use server
  `RESEND_API_KEY` or a private API key entered in the UI and encrypted for the
  campaign owner. It does not change `RESEND_FROM` or the check-in mail settings.
  Saved configs use `smtp_public.provider: "resend"` with `keySource`, sender
  and reply-to fields; the existing `smtp_secret` holds only the encrypted private
  key (empty for the server key). Old configs without `provider` remain SMTP.
  A sending-only Resend key cannot list domains: **Kiểm tra Resend** reports
  this limitation instead of calling the key invalid or claiming verification.
  Full-access keys can check the sender domain. Neither check sends an email.
- **Cách gửi thư → CC mail (tùy chọn)** accepts up to 20 comma/semicolon-separated
  email addresses for each provider. CC is stored in the existing `smtp_public.cc`
  config, copied into new batches, and included on every personalized message and
  test send. Missing CC in legacy records means no copies. Addresses are validated,
  deduplicated case-insensitively and excluded if identical to the current To address.
  SMTP partial To/CC acceptance pauses as `uncertain` for operator review. Opens by
  CC recipients count against the same row's tracking pixel. No SQL migration needed.
- **Xử lý Email trùng** defaults to skipping duplicate addresses (also for old
  templates without `duplicateEmailPolicy`). Drafts can select **Gửi riêng từng
  dòng** (`duplicateEmailPolicy: "allow"`) so one speaker with multiple reports
  gets a separate personalized email/card per row. Save after switching modes.
  Invalid emails still skip; each row keeps its own send progress/open tracking.
  Each sending batch keeps its policy; SQL identity remains the source row.
- The recipient section can edit each imported cell while the campaign is a
  draft; preview and email validation update immediately. Save edits before sending.
  The send button is always visible, and is enabled after saving valid data.
- After sending starts, **Chỉnh sửa / tạo đợt mới** copies the saved list,
  template, attachments, card and saved sender account into a separate draft.
  Pause and wait for any in-flight message first. Edit cells or replace Excel,
  save, then explicitly send the new batch; all valid rows receive a new email,
  including recipients of the previous batch. No email is sent when copying.
  `previous_campaign_id` links back through **Xem tracking đợt trước**; the
  original recipient IDs, tokens and results stay intact and old pixels still work.
- A campaign can upload shared files (up to 10 files, 10MB each and 20MB total)
  and can attach a personalized invitation card rendered from the existing
  overlay editor as a JPG, PDF, or both. Each row is rendered server-side before
  its delivery request; both providers accept only server-prepared buffers.
  The card editor's **Lưu vị trí** reuses **Lưu chiến dịch** to persist the layout
  alongside the current list/template/sender; it never starts sending. The button
  respects existing draft, row and sender validation, and saved campaigns reopen
  with the same fields. Campaign cards keep explicit saving rather than autosave.
- `survey-uploads` accepts images, PDF, Word, Excel and PowerPoint attachments.
  Existing installations run `supabase/email-attachments.sql` to add document
  MIME types while preserving current limits, custom types and storage policies.
  Regression: `node --test scripts/test-email-attachments.cjs` (optional SQL
  runtime uses `MAIL_MERGE_TEST_DEPS`, like the mail-merge checks).
- In text/heading/button blocks, select content and press **In đậm** or Ctrl+B
  (Cmd+B on Mac) to toggle bold; selections never split a merge placeholder.
  The block's optional `format: "markdown"` interprets only `**bold**` authored
  in the template, before inserting escaped cell values. Older blocks without
  this flag retain their plain text, including literal asterisks. Both preview
  and both providers use the same renderer; plain-text mail omits formatting markers.
- In paragraph/heading blocks, **Chèn liên kết** or Ctrl+K (Cmd+K on Mac)
  opens a dialog to insert, edit or remove a hyperlink on selected text. Merge
  fields and bold labels are supported; link targets allow HTTP/HTTPS/mailto only.
  `inlineLinks: true` enables author-written `[label](<url>)` before substituting
  escaped cell values, keeping older plain/markdown blocks literal. Bold changes
  format label characters and never URLs. Both providers and preview share this
  renderer; plain-text mail includes the destination in parentheses.
- `/api/admin/mail-merge` requires a writable admin. Campaigns are scoped to the
  creating account and use separate `mail_merge_campaigns` / `mail_merge_recipients`
  tables, with no survey/registration/check-in links. Private keys/passwords use AES-256-GCM
  encryption with owner binding; API responses never return encrypted/plain secrets.
- Save before sending. Keep the tab open; it drains one message per request.
  SQL claims serialize across tabs/devices, freeze each batch after sending begins,
  and preserve per-recipient progress. Provider acceptance means `sent`, not delivery.
  Connection loss with unclear acceptance pauses for operator review; stale claims
  become `uncertain` after 3 minutes and are never automatically resent.
- Resend sends through the fixed HTTPS API with an idempotency key per claimed
  recipient/attempt, no automatic retries, and the same attachments/cards/open
  tracking as SMTP. Network errors, 5xx, timeouts or ambiguous responses require
  operator review; explicit rejections become failed rows. Provider changes require
  a draft/new batch; paused campaigns can update credentials in their saved provider.
  No additional SQL migration is needed for Resend on an initialized mail-merge DB.
- SMTP uses the entered account (TLS or mandatory STARTTLS), independently of
  `EMAIL_PROVIDER` and the existing check-in sender. Public DNS/IP checks prevent
  the custom host from accessing LAN/metadata endpoints. No real test messages
  should be sent during development without a user-specified recipient.
- **Theo dõi mở thư** adds an opaque per-recipient image URL at
  `/api/mail-merge/open/[id]`; the server stores only a token digest and exposes
  the first-open timestamp/count in the campaign table. Tracking can be disabled
  per campaign, and image blocking or privacy prefetching can make the metric
  incomplete.
- Run `supabase/mail-merge.sql` on existing installs; fresh `schema.sql` includes
  the same tables/RPCs. RLS and revoked browser privileges keep credentials private.
- Regression: `node --test scripts/test-mail-merge.cjs`; optional SQL dependency
  setup is documented there. `node scripts/test-mail-merge-ui.cjs` exercises XLSX,
  field insertion, preview, Resend/SMTP forms and mobile layout against mocked APIs
  (requires Playwright; its dependency directory can be set via `MAIL_MERGE_UI_DEPS`).
  `node scripts/test-mail-merge-sheets-ui.cjs` uses the same setup for multi-sheet
  XLSX/XLS, switching/cancel/error preservation, save/reload, CSV/paste and mobile.

## Tools & mini-games (added)

### Registration prize wheel

- Tool management requires explicit `admin_members.prize_draw_enabled = true`,
  default false for every role including owners. Owners grant/revoke it per member
  in `/admin/permissions`; viewers with a grant remain read-only. Sidebar, command
  palette and the management page hide/deny the tool without a grant, and every
  admin API request rechecks the grant. Public registration and spinning stay public.
  Run `supabase/prize-draw-permissions.sql` on existing installations; setup script,
  fresh schema and permissions bootstrap include it. Regression:
  `node --test scripts/test-prize-permissions.cjs` (same `PRIZE_TEST_DEPS`).
- `/admin/tools/prize-draw` is an independent tool within this website, retaining
  the shared login and explicit tool permission. Tabs manage settings, a private
  registration form, gifts and guests. Public registration is
  `/prize-draw/[id]/register`; `/prize-draw/[id]` is the mobile wheel. Reuses QR,
  normalization, field types, confirmation UI and admin auth; `PrizeWheel` is shared
  with Booth Draw. New campaigns/registrations never create CME forms or responses.
- Create a sample demo or a live draft. Defaults: 120 bottles, 90 bags, 60 umbrellas,
  30 special gifts. Both demo and live campaigns open/pause/close manually through
  status; there are no start/end controls or date-window restrictions. Historical
  `starts_at`/`ends_at` values are retained but ignored; new campaigns leave them null.
  Re-run `scripts/setup-prize-draw.cjs` to update the SQL functions on existing installs.
  Demo and live campaigns have completely separate inventory.
  Demo/live identity and phone question cannot change. There is no reset.
- One normalized Vietnamese phone per campaign, one draw per entry. No OTP: this
  deduplicates supplied phone numbers, not verified people. Each campaign uses a
  scoped HttpOnly cookie; another device cannot reclaim an entry by entering its phone.
  Lost cookies require operator assistance; never issue a second draw automatically.
- Form fields and presentation live in `prize_campaigns`; answers live only in
  `prize_entries`. Public submission uses `/api/prize-draw/[id]` with a campaign
  revision check under the SQL lock. Supported fields: text, paragraph, phone,
  choice, date, province, rating, NPS and sections/images. The phone stays required
  and unconditional. Fields can be added/reordered/removed before the first entry;
  afterwards their structure is locked. Form title/introduction/thanks remain editable.
- `prize_campaigns`, `prize_items`, `prize_entries` and draw/admin RPCs are service-only.
  Migration copies old form fields once, detaches CME foreign keys and preserves
  all entries, awards and stock. Old CME forms are deletable independently; no old
  form/response is automatically deleted. Restrictive RLS still protects archived
  response copies. Printed `/s/[legacy_form_id]` links redirect to the private form
  even after the CME form is deleted. A deleted campaign returns not-found.
- All stock changes/draws lock the campaign. Weight is remaining quantity; zero-stock
  gifts never win. Registration does not reserve stock. Sold-out stops new registration
  and draws. Retries restore the first stored award, even after pause/close.
  Save uses revision checks; quantities cannot fall below awarded counts; after any
  entry, old prize IDs cannot be removed. Redemption is optional and idempotent.
- Admin can edit branding, dates, gifts/counts, status and redemption instructions;
  look up guests and confirm handout. CSV escapes formula injection; list/export is
  explicitly limited to the latest 1,000 registrations. Stock stats use all awards.
- Gift images accept HTTPS URLs or authorized uploads (JPG/PNG/WebP, up to 4 MB).
  `/api/admin/prize-draw/asset` checks the tool permission, decodes/resizes with Sharp,
  then stores normalized WebP in public `prize-assets`, with no browser write grant.
  Sample gifts have local SVG illustrations. Winning entries snapshot the image URL.
  Deleting a campaign closes public access and removes it from the list using
  `deleted_at`; it preserves the ledger for reconciliation and requires confirmation.
- Apply `prize-draw.sql`, `prize-draw-permissions.sql`, then
  `supabase/prize-draw-standalone.sql` (all included in `schema.sql`), or run
  `node scripts/setup-prize-draw.cjs --seed-demo`. It creates only one sample demo,
  no guests/email, and never resets an existing demo. Optional `PRIZE_DB_POOLER_HOST`
  selects the project's known session-pooler host; password stays in `SUPABASE_DB_URL`.
- Regression: `node --test scripts/test-prize-draw.cjs scripts/test-prize-permissions.cjs
  scripts/test-prize-standalone.cjs`; `PRIZE_TEST_DEPS` can point
  to a temporary package folder with `@electric-sql/pglite` for actual SQL checks.
  `node scripts/test-prize-draw-ui.cjs` uses port 3111 (`PRIZE_E2E_BASE` override),
  Playwright from the same folder and optional `PLAYWRIGHT_CHANNEL=msedge`.
  Browser tests mock all auth/data/writes, test portrait/landscape/desktop, independent
  form editing, uploads, deletion and permission grants; they never send email.

- The public gift wheel uses `PrizeGiftWheel` (the Booth Draw wheel is unchanged).
  It reads the existing gift `image_url`, with a gift-icon fallback for missing or
  broken images. Up to six gifts show upright names; seven to twelve show numbered
  images matching the full gift list. The center and lower button share one guarded
  spin action. The server still awards the prize; the animation holds/highlights its
  segment before revealing the saved result. Reduced motion skips the spin/hold and
  confetti; restored results never replay confetti. No dependency or migration added.
  Regression: `node scripts/test-prize-wheel-ui.cjs` (same port/dependencies as above)
  covers real animation/alignment, keyboard, 320px/mobile/landscape/desktop, 1/2/4/6/12
  gifts, long names, image fallback, paused/registration states and reload without a
  second draw. All API calls are mocked.

- `/admin/tools/booth-draw` - booth lucky draw (admin); public at `/booth-draw`.
  Booth availability = no current assignment (`booth_assignments`), in SQL and
  UI alike: a booth vacated by "Chuyển sang gian trống" returns to the wheel, and
  a booth held ("gán trước") for a company that has not drawn cannot be a move
  target (`BOOTH_RESERVED`). The wheel leaves off booths held for other undrawn
  companies (they can never be won); the selected company's own held booth
  stays, and the counters still show every free booth. Draw history (`booth_draw_results`) may list a booth
  twice. Existing projects run `supabase/booth-draw-reuse-booths.sql` once,
  together with deploying the code. A free-session passcode only acts on its own
  session (never `create_session`). The shared map `/booth-map/[token]`
  refreshes every 30s while visible and keeps the map image while its signed URL
  is fresh. Regression: `node --test scripts/test-booth-draw.cjs`.
- `/admin/tools/flap` - MC console for the "Lắc điện thoại, Đại bàng tung cánh"
  team game; creates a room, shows the join QR and the LED board link.
- `/flap/[code]` - player screen (shakes the phone; falls back to tap when the
  motion sensor is unavailable or denied).
- `/flap/[code]/board` - LED race board (open on the venue PC).
- `/api/flap/[code]` - GET room snapshot / POST create / PUT MC controls.
- `/api/flap/[code]/join` - issues a per-device session token (hash stored only).
- `/api/flap/[code]/score` - the referee: token check + per-second and per-batch
  score caps server-side, then Broadcast for the LED.

Architecture: phones POST batched score deltas to the API (referee), Postgres is
the ledger, Supabase Realtime Broadcast (`flap:<CODE>`) is the display channel,
and the LED board re-syncs from the API every 2s so a reconnect never loses the
true score. Run `supabase/flap-race.sql` once.

## Wish wall (added)

"Trao lời chúc, nhận yêu thương" — a two-screen experience:

- `/admin/tools/wish-wall` - create the event, theme, item, moderation,
  collector/background images, QR for the tablet and the LED wall.
- `/wish/[code]` - tablet/mobile: pick a symbol, type or draw a wish, send
  (optional `?edge=left|right|center|bottom` overrides the event default;
  `center` retains its legacy meaning of entry from the top of the LED).
- `/wish/[code]/wall` - LED screen: wishes enter from the chosen edge,
  then drift and slowly crystallize into a collective shape
  (heart/star/flower/text/image). A sound toggle (WebAudio whoosh/chime) and a
  fullscreen button sit in the header; completion triggers a flash + fireworks.
  The admin Setup tab has one QR per tablet edge (left/center/right/bottom) and the
  Display tab has a "Gửi lời chúc thử" button (broadcast-only demo wish).
- After sending, the tablet shows a random wish from someone else
  ("Một lời chúc gửi đến bạn").
- `/api/wish/[code]` - GET snapshot (public; `?scope=all` + admin bearer for
  the moderation queue), POST `create` (admin) / `submit` (public),
  PUT `settings|moderate|delete|clear|spotlight|absorb-all` (admin).
- `/api/wish/[code]/asset` - admin upload for collector/background
  images into the public `wish-assets` bucket.

Architecture: phones POST to the API (referee: length caps, per-IP cooldown,
moderation), Postgres is the ledger, Supabase Realtime Broadcast
(`wish:<CODE>`) is the display channel, and the LED wall re-syncs from the API
every 6s so a reconnect never loses a wish. The wall renders on Canvas 2D
(no extra deps) and only tracks a bounded number of floating items; older
wishes absorb into the target shape.

Run (or re-run for an existing installation) `supabase/wish-wall.sql` before
using the bottom edge. This preserves existing events/wishes and the `center`
default. Tablets fly right for left entry, left for right entry, down for
center/top entry, and up for bottom entry. Omitted API edges use the event
default; explicit invalid edges return HTTP 400. Partial settings updates
preserve omitted values. The collective shape is procedural; upload a designed
image from the admin Setup tab to replace it.

Regression checks: `node --test scripts/test-wish-wall.cjs`; optional full
React/SQL check setup is documented at the top of that script.

## Data Model Note

The app keeps the legacy `quizzes` table as a lightweight owner/container table
for compatibility. The UI calls these records forms/events. The important tables
are:

- `quizzes` - owner-scoped form container
- `surveys` - registration form settings
- `survey_questions` - form fields
- `survey_responses` - registrations and check-in status
- `face_registrations` - VIP face embeddings
- `admin_members` - owner/admin/viewer access to admin routes

For a new Supabase project, use `supabase/schema.sql`. It is trimmed for this app
and intentionally does not include game tables such as rooms, players, answers,
items, polls, slides, or badges.

## Keep

- `src/lib/forms.ts`
- `src/lib/surveys.ts`
- `src/lib/ekyc.ts`
- `src/components/admin/Forms*`
- `src/components/admin/SurveyEditor.tsx`
- `src/components/survey/*`
- `src/components/ekyc/*`
- check-in routes under `src/app`

## Game portal (added)

This app now also hosts the EventPlay game portal (kiosk mini-games):

- `/games` - public catalog; all 19 modules are open, no login required.
- `/games/play?module=<id>` - embeds `/studio/index.html#/games/<id>` in an iframe.
- `worddecode` ("Giải Mã Ô Chữ") lives in `D:/Game Mới/src/modules/WordDecode/`.
  Its video-reference flow uses separate full-stage screens: start → letter-row
  board → timed question/feedback → manually choose a picture tile → board →
  full-image result. By default every answered question (including wrong/timeout)
  grants exactly one reveal; only correct answers award points. Back grants nothing.
  Cài đặt → Luồng chơi has “Cho mở mảnh ảnh khi trả lời sai” (`allowOpenOnWrong`,
  default true for new/old projects). When disabled, wrong/timeout returns to the
  board without revealing letters or an image tile. Each question has exactly
  one attempt: correct, wrong and timeout all lock that row. The game finishes
  after all questions are answered and earned reveals are spent, even with no
  tiles earned. The final full-image result reports actual tiles opened in the
  round. Only replay resets attempts. Correct answers grant exactly one tile.
  Patches: `worddecode-wrong-answer-policy.patch`, then
  `worddecode-single-attempt.patch`; regression:
  `node scripts/test-worddecode-policy.cjs` (mocked shares, no database writes).
  Replay returns to start. New projects default to 4 questions / 2×2 image;
  older projects retain their configured questions/grid. Each question has an
  optional `phrase` (fallback: correct answer text); optional `background` is
  independent of `revealImage`. Source changes are preserved in
  `scripts/studio-patches/worddecode-flow.patch`; guest-only regression:
  `node scripts/test-worddecode-flow.cjs`. It is bundled like
  the others: rebuild the studio with `VITE_BASE=./`, then run
  `node scripts/import-studio.cjs "D:/Game Mới/dist"`. It is reachable at
  `/games/play?module=worddecode`.
  Follow-up source patch: `worddecode-share-music-celebration.patch` keeps music
  continuous through WordDecode completion/replay (stops on exit), retries
  browser-blocked audio after interaction, and celebrates the last image tile.
  Shared result screens hide library actions for play-only links and retain
  them for edit links, based on the API-returned permission. Regressions:
  `node scripts/test-game-music.cjs`, `node scripts/test-worddecode-polish.cjs`
  (mocked shares; no database writes).
- `/api/game/entitlements` - public; returns all `allowedIds` and `user: null`.
- `/api/game/session` - POST verifies a Bearer token and sets the HttpOnly studio
  session cookie for account sync; DELETE clears it on sign-out/guest launch.
  Guest launch sends `token: null` to the iframe and plays with local browser
  storage. Login is optional and only needed for cloud saves/uploads.
- `/api/game/save` - GET/PUT per-user studio state (workspace sync).
- `/api/game/assets` - uploads to Supabase Storage bucket `game-assets` (public,
  per-account quota: 30 files / 60MB).
- `/games/shared/[token]` - public play/edit capability link; embeds the isolated
  studio `#/shared/<token>` route. Recipients do not need an account.
- `/api/game/shares` - authenticated owner creates, publishes, changes edit access
  or revokes a project's shared edition. The studio has **Chia sẻ** on each
  project card and in its editor. Play and edit links use separate random tokens.
- `/api/game/shared/[token]` - public GET; PUT requires the current edit token
  and revision. Play links cannot write. Edit re-enable rotates the edit token.
- `/api/game/shared/[token]/assets` - edit-token media upload, charged to the
  original owner's existing Storage quota; play links cannot upload.
- `studio/` - prebuilt EventPlay Studio bundle, served by the public
  `/studio/[[...slug]]` route (do not edit by hand).
- `public/games/covers/` - optimized copies of demo images and screenshots from
  `D:/Game Mới`, mapped by `cover` in `src/config/gameModules.json`. Re-import
  with `node scripts/import-game-covers.cjs "D:/Game Mới"` after exporting a new
  catalog. Modules without original cover art keep their icon fallback.

Auth handshake: `/games/play` posts an access token to the studio iframe via
`postMessage` after the iframe sends `{ type: "eventplay:ready" }` (null for guests). The studio
calls the game APIs with `Authorization: Bearer <token>`. A standalone studio
tab can use the verified HttpOnly cookie for account APIs instead. The save and
asset upload APIs still require authentication; guests do not sync to Supabase.

Sharing publishes a separate edition containing one project, its selected theme
and referenced media/music. It never publishes the whole workspace or scores.
Owner changes to the private project require **Cập nhật nội dung**; anonymous
edit recipients use **Lưu thay đổi** to update the shared edition. Revision
checks prevent stale/simultaneous saves from overwriting each other. Shared
sessions never hydrate/write the recipient's normal `eventplay-studio` storage
or sync their account. Revocation prevents new loads/saves; already-loaded game
content remains in a recipient's tab. Capability URLs should not be logged.

Session regression checks: `node --test scripts/test-game-session.cjs`.

SQL to run once: `supabase/game-modules.sql`, `supabase/game-saves.sql`,
`supabase/game-shares.sql` (service-role API only; no browser table privileges).
`node scripts/setup-game-shares.cjs` applies the sharing migration with
`SUPABASE_DB_URL`; optional `GAME_SHARE_DB_POOLER_HOST` selects the project's
session pooler on networks without direct database IPv6 access.
Sharing regression: `node scripts/test-game-sharing.cjs` (local server on 3001;
`GAME_E2E_BASE` can target production). Creates confirmed throwaway Supabase
accounts, sends no email, and removes test accounts/media afterward.

Rebuild the studio bundle from the EventPlay project with `VITE_BASE=./`, then
run `node scripts/import-studio.cjs "D:/Game Mới/dist"` to copy and optimize it.
Source changes for Camera / Mouse / Touch HandSlice are preserved in
`scripts/studio-patches/handslice-pointer.patch` (already applied locally).
See the adjacent README for rebuild instructions. HandSlice shows a control
picker before mounting the engine; pointer mode never opens the camera,
including the win screen. Regression: `node scripts/test-handslice-input.cjs`.
Sharing source changes are preserved in `scripts/studio-patches/game-sharing.patch`
(already applied locally). It includes the CORS fix for Supabase-hosted Jigsaw
pictures so shared uploads can be drawn into puzzle-piece canvases.
Decode Letters long-question/answer layout changes are preserved in
`scripts/studio-patches/decodeletters-long-text.patch` (already applied locally).
Text wraps without line clamping; long content scrolls above the fixed Confirm
action. Regression: `node scripts/test-decodeletters-text.cjs` covers desktop,
phone and short landscape screens using guest fixtures only.
The follow-up `scripts/studio-patches/decodeletters-ui.patch` adds a responsive
picture panel (including phones), larger touch controls, compact help and next-step
guidance. Decode Letters tutorial/chrome/results use Vietnamese independently of
the workspace language. The result shows the complete reveal image with a
final-image fallback, and supports replay and combo progression. The same test
also checks all four image unlocks and replay at every viewport.

Note: `/games/play` is the game launcher and is unrelated to the quiz-app's
`/play` player runtime mentioned below.

## Event Landing Page Builder & Custom Subdomain (`hoithao.*`)

- Every created Event (`POST /api/admin/events`) automatically generates a unique
  Vietnamese-safe ASCII `slug` and a default modular `landing_config` (v1) using
  one of 5 WCAG-AA curated presets (`medical-cme`, `executive-summit`,
  `gala-awards`, `tech-workshop`, `minimal-editorial`), with optional one-click
  Registration + PayOS form creation (`POST /api/admin/events/[id]/create-form`).
- Routes:
  - `/admin/events`: Event Hub with status/domain badges, preset picker, live URL
    copy, and direct links into the Builder Studio, forms, attendees, and QR scan.
  - `/admin/events/[id]/landing`: full-viewport 3-pane drag-and-drop Landing
    Studio (`AdminShell` sidebar collapses automatically) with 15 modular blocks
    (`hero`, `countdown`, `highlights`, `about`, `agenda`, `speakers`, `tickets`,
    `registration`, `venue`, `sponsors`, `gallery`, `faq`, `cta_banner`, `footer`,
    `custom_block`), `@dnd-kit` sortable layers + single-pointer Up/Down controls,
    live `@container` responsive canvas (Desktop / Tablet 768px / Mobile 390px),
    50-step Undo/Redo, 1.2s serialized autosave with optimistic `expected_updated_at`
    checks, asset uploads (`POST /api/admin/events/[id]/landing/assets` via `sharp`
    into `event-landing-assets`, no SVG), and DNS/Vercel domain verification
    (`POST /api/admin/events/[id]/landing/verify-domain`).
  - `/e/[slug]` & `/e/domain-not-found`: public Server Component renderer using
    `loadPublicEventLanding` (strict `service_role` column allowlist — `anon` has
    no table access on `public.events`). Draft edits save to `landing_config`
    without altering live `landing_published_config`; unpublished drafts are only
    viewable with a 2-hour HMAC-SHA256 `?preview=` token (`noindex, nofollow`).
- Custom domain/subdomain routing (`src/proxy.ts` — Next.js 16 Proxy):
  - Bypasses primary/Vercel/localhost hosts with zero DB calls (`*.localhost`
    supported for dev/Playwright tests).
  - Rewrites custom domains (e.g. `hoithao.philao.vn`) `/` → `/e/[slug]` and
    `/register` → `/#dang-ky`; passes through `/api/*`, `/payment/*`, `/checkin/*`,
    `/s/*`, `/e/*`; redirects `/admin*`, `/login`, `/signup`, `/scan/*`,
    `/face-checkin/*`, `/attendees/*` to canonical platform host; rewrites
    unmatched/unpublished hosts to `/e/domain-not-found`.
- Embedded Registration & PayOS Checkout:
  - `PublicSurveyView` supports `mode="embedded"` with RSC-preloaded safe survey
    data (`checkin_pin`/`smtp_account_id`/`email_*`/`pdf_template` redacted),
    ticket-tier prefill from `TicketsBlock`, and optional server-validated
    `PaymentConfig.pricingMode = "by_choice"` tiered/0-VND pricing.
  - `POST /api/payos/create-payment` enforces closed forms, hides paid duplicate
    `responseId`, preserves existing guest answers, and verifies custom domains
    before building `returnUrl`/`cancelUrl`. `POST /api/payos/webhook` verifies
    paid amount, guards idempotent transitions, and invokes `sendCheckinEmail()`
    directly in-process. `GET /api/payos/status` reconciles pending orders cleanly
    for `/payment/success` & `/payment/cancel`.
- Migration: run `supabase/event-landing.sql` or `node scripts/setup-event-landing.cjs`
  (supports `EVENT_LANDING_DB_POOLER_HOST` on IPv4-only networks; `--dry-run`
  supported). Fresh installs include the same DDL in `supabase/schema.sql`.
- Regression:
  - Unit/route suite: `node --test scripts/test-event-landing.cjs` (10 tests,
    mocked DB/PayOS, zero network/writes).
  - Browser E2E UI suite: start built app on port 3110 and run
    `node scripts/test-event-landing-ui.cjs` (optional `PLAYWRIGHT_CHANNEL=msedge`,
    `SCREENSHOT_DIR`; all auth/DB/PayOS APIs mocked).

## Whole-Site Security & Performance Hardening

- Database security migration: `supabase/security-hardening.sql` /
  `node scripts/setup-security-hardening.cjs` (restricts `survey-uploads` DELETE
  to `can_manage_forms()`, revokes legacy `checkin_session`/`uncheckin_session`
  RPCs from non-service roles, replaces public DELETE on `survey_responses` with
  admin-only delete, and installs `trg_guard_survey_response_sensitive_columns`
  blocking non-service/non-admin tampering on `payment_*`/`checked_in*`/
  `session_checkins`).
- Auth & endpoint hardening: consolidated admin APIs onto `authorizeAdminApi`,
  closed `permissions/status` unauthenticated owner bypass, validated `?next=`
  redirects in `AuthForm`, blocked unpaid anonymous QR email triggers in
  `/api/send-checkin-email`, fail-closed `RESEND_WEBHOOK_SECRET` in production,
  added SSRF-safe `src/lib/server/safe-fetch.ts` for email overlay/PDF fetches,
  and sandboxed email preview iframes.
- Performance & UX:
  - `GET /api/admin/dashboard/summary` aggregates paginated dashboard/form counts
    and 7-day series server-side (eliminating 1,000-row PostgREST truncation).
  - `GET /api/public/checkin-pass/[id]` powers `/checkin/[id]` with guest name,
    assigned hall, session status badges, canonical QR URL, and PayOS retry CTA.
  - Root font stack switched to Vietnamese-ready `Be Vietnam Pro` with dynamic
    `metadataBase`; legacy `globals.css` `!important` overrides scoped with
    `:where(:not([data-lp-root]):not([data-lp-root] *))` for full Landing Page
    theme isolation; `/` converted to a Server Component; heavy Recharts/pdf-lib/
    eKYC modules lazy-loaded; `eslint.config.mjs` ignores `.agents/**`.

## HSCC-Base Multi-Event Portal & Simple Element Editor ("Website-Inside-a-Website")

- Newly created Events default to `portal_mode = 'hscc'` (`POST /api/admin/events`),
  spawning a conference micro-site modeled on `d:\Web HSCC` plus its own dedicated
  per-event CMS Dashboard. Optional `seed_hscc_sample: true` populates starter
  speakers, session groups, overview tables, and schedule sessions; `hscc_theme_preset`
  selects one of 4 HSCC palettes (`botanical-green` default, `royal-navy`,
  `crimson-gala`, `ocean-teal`).
- Public Micro-Site & Custom Subdomain (`hoithao.*`):
  - `/e/[slug]`: HSCC botanical-medical landing page (`HsccPublicSite`, isolated via
    `data-lp-root="true"`, `Montserrat` + scoped `Samsung InterFace` fonts under
    `public/hscc/`): sticky navbar, hero with countdown/venue, accent-insensitive
    `HsccGlobalSearch`, multi-track `HsccOverviewTables` (`"Chương trình tổng thể"`),
    WAI-ARIA `HsccScheduleTabs` (`programRank` + `posterSession` 1/2), `HsccSpeakersGrid`,
    `#dang-ky` registration CTA / inline `PublicSurveyView`, sponsors, and footer.
  - `/e/[slug]/speaker/[speakerId]`: event-scoped speaker & chairperson profile
    with dynamic `profile` OpenGraph metadata, `Phiên chủ tọa`, and `Báo cáo`.
  - `/e/[slug]/dang-ky`: external URL redirect when `registration.mode = 'external_url'`,
    otherwise HSCC-branded registration page embedding `PublicSurveyView` with PayOS
    fixed/tiered checkout, QR check-in pass, and confirmation email.
  - `src/proxy.ts` transparently rewrites custom subdomains `hoithao.<domain>/`,
    `/dang-ky`, and `/speaker/<id>` to `/e/[slug]/**` (with `x-event-custom-domain`
    and `x-event-slug` headers so internal links omit `/e/[slug]`), excludes `hscc/`
    and `.otf` static assets in `config.matcher`, preserves `/register` → `/#dang-ky`
    and `/admin*` platform redirects, and rewrites unknown paths to `/e/domain-not-found`.
- Dedicated Per-Event Dashboard (`/admin/events/[id]/portal/**`):
  - `AdminShell` automatically collapses on `/admin/events/[id]/portal/**` so each
    event runs inside its own dark `slate-900` HSCC sidebar (`EventPortalShell`,
    `data-lp-root="true"`) with a prominent **← Quay về I-solution Manager** switch.
  - Modules: `/portal` (Overview KPIs, live URL & custom domain, 1-click sample seed,
    recent registrations), `/portal/design` (2-pane **Simple Element Editor** with 5
    flat element groups, live click-to-edit `<HsccPublicSite editMode />`, 4 color
    palettes, direct `event-landing-assets` uploads, Zalo 1200×630 preview, DNS check,
    and draft/published snapshot isolation with `expected_updated_at` 409 guard),
    `/portal/speakers`, `/portal/session-groups`, `/portal/schedule` (smart auto-create
    speaker/session-group on save), `/portal/registrations` (reads `primary_survey_id`
    `survey_responses`, PayOS & check-in filters, manual check-in, resend QR, formula-safe
    UTF-8 BOM CSV export; respects `ATTENDEE_DELETION_ENABLED = false`), and
    `/portal/registration-fields` (quick form fields & PayOS fixed/tiered settings
    saving via `/api/admin/forms/[id]/save`).
- PayOS Bank Statement Reconciliation & Accounting Audit:
  - `GET /api/payos/status` and `POST /api/payos/webhook` persist full payer/bank
    reconciliation columns (`payment_reference`, `payment_payer_name`,
    `payment_payer_bank`, `payment_payer_account`, `payment_transaction_datetime`)
    with schema-cache fallback, and safely backfill missing bank fields on
    already-paid rows without altering `paid_at` or re-sending check-in emails.
    `POST /api/payos/create-payment` also returns `alreadyRegisteredFree: true`
    for legacy `not_required` duplicate emails.
  - `POST /api/admin/events/[id]/portal/registrations/reconcile` (admin+ only)
    reconciles a single `responseId` or up to 50 pending/missing-info PayOS orders
    against PayOS (transitioning paid with in-process QR email, updating expired/
    cancelled/failed statuses, or backfilling missing bank fields on paid rows).
  - `/portal/registrations` supports searching by PayOS order code (`CME-*`), FT
    bank reference, payer name/bank/account, filtering `payment=missing_payer_info`,
    bulk/per-row **Đối soát PayOS**, a **Đối chiếu sao kê ngân hàng (PayOS)**
    detail card (with proxy-transfer detection and 1-click FT/order copy), and
    9-column PayOS accounting exports in both Portal CSV (`?format=csv`) and Form
    Report Excel/CSV (`src/lib/report-export.ts`, with `payment_raw` fallback).
- Backward compatibility: the previous 15-block drag-and-drop builder
  (`/admin/events/[id]/landing`, `portal_mode = 'builder'`) remains intact in code
  for legacy/builder events while new events default to HSCC mode.
- Migration: `supabase/hscc-portal.sql` / `node scripts/setup-hscc-portal.cjs`
  (adds `portal_mode`, `hscc_config`, `hscc_published_config` on `public.events` plus
  event-scoped `event_speakers`, `event_session_groups`, `event_sessions` with FK/
  composite indexes, `(select ...)` RLS policies, and `revoke all from anon`; supports
  `HSCC_PORTAL_DB_POOLER_HOST` on IPv4-only networks and `--dry-run`). Synced into
  `supabase/schema.sql`.
- Regression:
  - Unit/route suite: `node --test scripts/test-hscc-portal.cjs` (plus existing
    `node --test scripts/test-event-landing.cjs`).
  - Browser E2E UI suite: `node scripts/test-hscc-portal-ui.cjs` (port 3111, optional
    `PLAYWRIGHT_CHANNEL=msedge`, `SCREENSHOT_DIR`; mocked auth/DB/PayOS APIs only).

## Live Duplicate Check, 3-Tier Early-Bird Pricing & Local VietQR Bank Transfer

- **Live Duplicate Check While Typing** (`src/lib/duplicate-check.ts`,
  `src/lib/server/duplicate-check.ts`):
  - Configured per registration form under `surveys.checkin_theme.duplicateCheck`
    (`enabled`, `autoDetectEmailPhone`, `questionIds`, `excludedQuestionIds`;
    enabled by default on registration forms for auto-detected phone and email
    fields, with 1-click **Check trùng** toggles per candidate `text`/`phone`
    question in `SurveyEditor` and `PortalRegistrationFieldsManager`).
  - `PublicSurveyView` normalizes email, VN phone (`+84`/`84`/punctuation), and
    CCCD/CMND/ID values and debounces (`500ms` + immediate `onBlur`, with
    `AbortController` and sequence guard, skipped in `preview`) calls to
    `POST /api/public/surveys/[id]/check-duplicate`. Rate-limited per IP
    (30/min per survey, 120/min global) with strict question allowlisting and
    zero PII in responses (`{ ok, duplicate, status?, fieldKind?, message? }`).
  - Renders inline checking, emerald `"Hợp lệ"`, amber `pending`
    warning, and red `paid`/`registered` alert that blocks double-submit and
    clears stale form-level errors once fixed.
  - Authoritative server-side enforcement runs on `POST /api/public/surveys/[id]/register`
    (bank transfer & free forms) and `POST /api/payos/create-payment` (blocking
    cross-email phone/CCCD duplicates with 409 while preserving same-email
    pending PayOS resume), never leaking `responseId` or QR credentials.
- **3-Tier Early-Bird Pricing & Local EMVCo VietQR Bank Transfer**
  (`src/lib/payment-pricing.ts`, `src/lib/vietqr.ts`,
  `src/components/survey/BankTransferVietQRCard.tsx`):
  - Extends `surveys.payment_config` with `paymentMethod` (`"payos"` default or
    `"bank_transfer"`), Vietnam GMT+7 `earlyBirdDeadline` / `earlyBirdLabel`,
    fixed `afterDeadlineAmount`, per-option `tierAfterDeadlineAmounts` (blank =
    unchanged), `tierDescriptions` benefits bullets, `tierBadges`, and `bankInfo`
    (`VIETNAM_BANKS` 6-digit Napas247 BIN, account number/name, `transferTemplate`
    with `{{name}}`/`{{phone}}`/`{{tier}}`, and sponsor `note`). No SQL migration
    is required.
  - `BankTransferVietQRCard` generates EMVCo Napas247 VietQR payloads with
    CRC-16/CCITT-FALSE locally via `qrcode` (`data:image/png;base64,...`, zero
    external `img.vietqr.io` requests), displays and copies bank-safe ASCII
    transfer content matching the QR payload, updates dynamically on tier switch
    and name input, and supports high-res PNG download.
  - Paid `bank_transfer` submissions create `payment_status = "pending"` rows
    via `POST /api/public/surveys/[id]/register` and display `"Đăng ký thành công
    — Chờ xác nhận chuyển khoản"` with a locked VietQR card and NO premature
    check-in QR or email. `POST /api/admin/forms/[id]/confirm-payment` (writable
    admin+, wired to 1-click **Xác nhận CK** in `PortalRegistrationsManager`)
    idempotently marks `pending → paid`, records optional FT reference/payer/bank,
    and sends the check-in QR email once in-process.
- Regression:
  - Unit & API route suite: `node --test scripts/test-dup-pay-vietqr.cjs` (7
    offline tests covering VietQR CRC/TLV, Early-Bird cutoff pricing, duplicate
    normalization, check-duplicate/register/create-payment/confirm-payment APIs;
    zero DB writes or emails).
  - Browser E2E UI suite: `node scripts/test-dup-pay-ui.cjs` (port 3112,
    optional `DUP_PAY_E2E_SPAWN=1`, `CHECKIN_TEST_DEPS`, `PLAYWRIGHT_CHANNEL=msedge`,
    `SCREENSHOT_DIR`; 100% mocked APIs/auth across Desktop `1440×900` & Mobile
    `390×844` covering live duplicate check, 3-tier Early Bird, local VietQR,
    Form Editor, and Portal `Xác nhận CK`).

## VNPAY-QR Payment Gateway (`v2.1.0`)

- Selectable per registration form via `surveys.payment_config.paymentMethod = "vnpay"`
  alongside `"payos"` and `"bank_transfer"` in both `SurveyEditor` and
  `PortalRegistrationFieldsManager`. Enforces VNPAY amount bounds (0đ free tier
  or 5,000đ – < 1,000,000,000đ). Reuses existing `survey_responses.payment_*`
  columns (`payment_order_code` = numeric `vnp_TxnRef`, `payment_link_id` =
  `vnpay:<yyyyMMddHHmmss>`, `payment_raw.provider = "vnpay"`). No SQL migration needed.
- Environment (server-only): `VNPAY_TMN_CODE` (sandbox: `PHILAOT9`),
  `VNPAY_HASH_SECRET`, `VNPAY_PAYMENT_URL` (default sandbox
  `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html`), `VNPAY_API_URL` (default
  sandbox `https://sandbox.vnpayment.vn/merchant_webapi/api/transaction`), optional
  `VNPAY_RETURN_URL` (defaults to `<safeOrigin>/payment/vnpay-return`).
- Endpoints & VNPAY SIT compliance (`src/lib/server/vnpay.ts`):
  - `POST /api/vnpay/create-payment`: server-authoritative pricing, duplicate/closed
    guards, 0đ free-tier QR email, clean `vnp_ReturnUrl` (`/payment/vnpay-return`
    without custom query params), GMT+7 `vnp_CreateDate`/`vnp_ExpireDate`, HMAC-SHA512.
  - `GET /api/vnpay/ipn`: official IPN URL returning HTTP 200 `{ RspCode, Message }`
    in strict VNPAY SIT order (`97` Invalid Checksum / TmnCode, `01` Order not found,
    `04` Invalid amount exact match, `02` Order already confirmed, `00` Confirm Success),
    updating `paid` or `cancelled`/`expired`/`failed` atomically and sending the
    check-in QR email once in-process.
  - `GET /api/vnpay/return` + `/payment/vnpay-return`: strictly read-only HMAC-SHA512
    Return URL verifier (never mutates DB so IPN never collides during SIT), polls
    read-only `GET /api/vnpay/status`, and offers explicit `reconcile=1` (`querydr`).
  - `POST /api/admin/events/[id]/portal/registrations/reconcile` detects provider
    per row and reconciles VNPAY orders via signed `querydr` (with response hash
    verification) alongside PayOS orders.
- Regression: `node --test scripts/test-vnpay.cjs` (offline mocked Supabase/fetch/
  email covering crypto, create-payment, all 6 VNPAY SIT IPN cases, read-only return,
  `querydr` status/admin reconcile, and report export).

## TMH 2027 invoice → PayOS (form-specific)

- Only the TMH 2027 form (`TMH2027_SURVEY_ID` in `src/lib/tmh2027-invoice.ts`,
  portal `tmh2027.philao.vn`) has a required "XUẤT HÓA ĐƠN" choice right below the
  fee question. "Có xuất hóa đơn" sends checkout to PayOS (QR) although the form's
  `payment_config.paymentMethod` stays `"vnpay"`; "Không" keeps VNPAY. All other
  forms are unchanged.
- The rule lives in `resolveTmh2027PaymentMethod()` and is applied in
  `PublicSurveyView` (which endpoint to call) and enforced server-side in
  `/api/payos/create-payment` and `/api/vnpay/create-payment`. Re-submitting an
  unpaid registration may switch gateway; only the invoice answer is updated on
  the stored row (`patchTmh2027InvoiceAnswer`).
- The question is found by its fixed id `e2027a15-…-000000000015` (fallback: a
  Có/Không choice whose text contains "xuất hóa đơn"). Three detail fields, in form
  order MST (`e2027a17`), tên đơn vị (`e2027a16`), địa chỉ (`e2027a18`), use `show_if` =
  invoice answer 1 and are only required when visible.
- MST lookup: a valid MST (10 digits, or 10-3 for branches) is looked up in the guest's
  browser via `https://api.vietqr.io/v2/business/{mst}` (free, no key, CORS `*`,
  ~5 requests/min per IP, so it must stay client-side) and fills tên/địa chỉ unless the
  guest typed their own (`lookupVnTaxCode` in `src/lib/tmh2027-invoice.ts`).
- Never put the word "email" in the label of a non-email text field: `isEmailQuestion`
  matches labels, and the field would then demand an e-mail address. No separate invoice e-mail field on purpose:
  `PublicSurveyView` takes the guest e-mail from the first e-mail-looking answer.
  Add all four with `node scripts/add-tmh2027-invoice-question.cjs` (dry-run) / `--apply`.
- Portal overview (TMH only, `HsccOverviewTables` props from `HsccPublicProgram`): titled
  "Chương trình tổng quát"; an overview row whose title starts with `##` is drawn as the
  heading of its time slot (e.g. `## PHIÊN CHUYÊN ĐỀ GỒM 4 CHỦ ĐỀ` above the 4 topic cells).
  Ceremonial items (khai mạc, bế mạc, Gala, ký kết, phát biểu) count as "phát biểu", not
  "báo cáo" (`isTmh2027SpeechSession` in `src/lib/hscc/program.ts`).
- Speaker photo for GS. Phạm Kiên Hữu: `public/hscc/images/speakers/pham-kien-huu.jpg`
  (served on the portal domain; `hscc/` and image extensions bypass `src/proxy.ts`).
- Needs `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY` on the deployment.

## Booth draw 3D view (Bốc thăm gian hàng)

- The draw tab (`DrawTab` in `src/components/admin/BoothDrawManager.tsx`) has a
  "Vòng quay | 3D" switch, remembered per computer in localStorage (`booth-draw-view`).
- 3D lives in `src/components/booth/Booth3DStage.tsx` (three.js + OrbitControls),
  loaded only through `next/dynamic` with `ssr: false`. The draw tab talks to it
  through `src/components/booth/booth3d-controller.ts` (`spin` → `land` → `stop`).
- Built from existing data only: the uploaded map is the floor texture (stretched
  to 16:9 like the 2D map's `object-fill`), each zone (x, y, width, height in %,
  rotation in degrees) becomes a framed booth. The hall size in metres is estimated
  so the median booth is "Gian chuẩn" metres wide (default 3, per session in
  localStorage `booth3d-size:<sessionId>`), unless the hall size was entered.
- Hall size and objects (stage, LED, column, door, table) are one JSON document,
  `booth_draw_sessions.layout` (`supabase/booth-draw-layout.sql`), cleaned by
  `cleanLayout` in `src/lib/booth-layout.ts`, edited in
  `src/components/admin/BoothMapEditor.tsx` (the "Sơ đồ" tab) and saved whole with the
  `update_layout` action. Positions are % of the map like booths. `loadBoothLayout`
  tolerates only the missing column; any other read error must fail the request, or
  the next save would wipe the layout. With a hall size every map box uses the hall's
  aspect ratio (`mapAspect`), never a fixed 16:9.
- The server still picks the booth (`draw` RPC); the 3D highlight starts at once and
  lands on the returned booth(s), including the auto-assigned final pair.
- No WebGL: the stage reports it and the tab falls back to the wheel.
- After the result card is closed the stage clears the spotlight and flies back to
  the pool being drawn (`reset`). Overview frames the whole hall when there is a map,
  otherwise just the booths.
- Admin theme gotcha: `globals.css` remaps `.text-white` to dark text everywhere outside
  `[data-lp-root]` (legacy light theme). White text on a dark or coloured surface in the
  admin must use `text-on-brand`, or it renders dark-on-dark.

## Event Mini-game Hub (/admin/tools/event-games)

- Reusable 3-game event mini-game hub alongside Flap Race, Wish Wall, and Prize
  Draw (shipped with a 1-click **Tạo mẫu YEP Tết (3 Game)** preset and 4 themes:
  `tet-red-gold`, `corporate-navy`, `gala-emerald`, `custom`):
  - **Game 1 (`quiz`)**: N timed multiple-choice questions (default 15 × 10s),
    auto-advance, no going back, server-clock anti-F5 resume with optimistic
    `current_index` lock, and `fixed` or `speed` (base + speed bonus) scoring.
  - **Game 2 (`lucky_envelope`)**: 1 unique shake/tap draw per employee (10s
    countdown, iOS/Android DeviceMotion + tap fallback), weighted random pick
    with optional per-reward stock caps (`maxStock`) via atomic SQL RPC
    `event_games_draw_envelope`, awarding `points` or `multiplier` (`all_points`
    or `previous_games` by station `sort_order`). Cannot redraw.
  - **Game 3 (`memory_quiz`)**: preloads composite artwork (default
    `/event-games/tet-memory-default.webp`, plus Nano Banana illustrated theme
    backdrops in `public/event-games/bg-*.webp`) before starting an immutable server-
    enforced observation window (default 60s via `observe_ends_at`), unmounts
    the image on transition, then runs timed multiple-choice questions (default
    5 × 15s, `fixed` or `speed` scoring).
- Shared Employee ID (`normalizeEmployeeCode`) & unified Leaderboard across all
  stations: supports `whitelist` (Excel-imported roster only), `open` (self-
  entry), and `hybrid` (default: matches Excel roster or allows self-entry as
  `unmatched` for admin reconciliation). Player sessions use per-campaign
  `HttpOnly` cookies (`eg_session_<campaignId>`) plus `X-Event-Game-Token`
  fallback (`HMAC` token whose SHA-256 is stored in `session_token_hash`).
  Public endpoints never leak `correctIndex` before a question is answered.
- Routes:
  - `/admin/tools/event-games`: 5-tab Admin Console (Overview & QR cards,
    Stations editor, Players Excel import & reconciliation, Live Leaderboard
    with styled `.xlsx` export, Branding & logo/image uploads via `sharp` into
    `event-game-assets`).
  - `/event-games/[code]`: mobile-first campaign hub & login with Realtime +
    visibility-aware live auto-open sync (no manual refresh needed when admin
    switches draft/paused → open), remembered employee code/session persistence
    across refreshes, and a header WebAudio sound toggle (`src/lib/event-games/sound.ts`).
  - `/event-games/[code]/[slug]`: individual station player (`quiz`,
    `lucky_envelope` with 3-step shake energy meter, golden coin burst & sound
    effects, `memory_quiz`).
  - `/event-games/[code]/board`: 16:9 LED/TV leaderboard with Top 3 podium,
    per-game filters, chime toggle, QR panel, non-fullscreen **Về game** back
    link to the campaign hub, and Supabase Realtime Broadcast
    (`subscribeEventGames`) + visibility-aware 3s polling fallback.
  - Dedicated short-link domain (`game.philao.com` or `NEXT_PUBLIC_EVENT_GAMES_URL`
    / per-campaign `settings.customDomain`, plus `game.localhost` for local tests):
    `src/proxy.ts` transparently rewrites `/` → `/event-games`, `/<CODE>` →
    `/event-games/<CODE>`, `/<CODE>/<slug>` → `/event-games/<CODE>/<slug>`, and
    `/<CODE>/board` → `/event-games/<CODE>/board` with zero DB queries while
    keeping `/event-games/**` working in parallel and redirecting `/admin*` back
    to the primary platform host.
- Migration: run `supabase/event-games.sql` or `node scripts/setup-event-games.cjs`
  (supports `--dry-run` and `EVENT_GAMES_DB_POOLER_HOST`). Strict RLS (zero
  `anon` table access, `service_role`-only `SECURITY DEFINER` RPCs
  `event_games_recompute_player_score` and `event_games_draw_envelope`). Synced
  verbatim into `supabase/schema.sql`.
- Regression:
  - Unit, PGlite SQL & mocked API suite: `node --test scripts/test-event-games.cjs`
    (optional `CHECKIN_TEST_DEPS` for PGlite SQL/RPC checks).
  - Browser E2E UI suite: `node scripts/test-event-games-ui.cjs` (port 3114,
    optional `PLAYWRIGHT_CHANNEL=msedge`, `CHECKIN_TEST_DEPS`, `SCREENSHOT_DIR`;
    Desktop `1440×900` & Mobile `390×844` with 100% mocked APIs).

## Avoid

- Adding `/host`, `/q`, `/r`, replay, host, item, poll, slide, or badge code
  back into this app (the quiz-app game runtime).
- Sharing env vars with the original quiz app.
- Logging uploaded files, phone/email data, or face embeddings.
