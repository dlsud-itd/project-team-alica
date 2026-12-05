# Checkpoint — Project Test Matrix (Updated Results)

Branch tested: `dev` (`6831cf2`, PR #144 / `main` `398ef8c`, PR #145 — includes PRs #136, #139, #142, #143, and #144)

**Automated & Manual Verification Summary:**

- Backend Unit Tests (`cd backend; npm test`): PASS — 21 / 21 test files passed, 229 / 229 tests passed; `npm run build` passed.

- Frontend Unit Tests (`cd frontend; npx ng test --watch=false`): PASS — 38 / 38 test files passed, 332 / 332 tests passed; `npm run build` passed.

- Manual UI Flows (submit-event, `/certificates/verify/:certificateCode`, `/admin/users` UI): PASS (Manual QA verified by user on prior baseline; UI polish, mail, and sorting/filter updates verified via component unit specs and production builds).

## 1. Authentication, Session & Profile (`/login`, `/register`, `/change-password`, `/profile`)

| **ID** | **Feature** | **Test Scenario** | **Role** | **Expected Result** | **Status** | **Actual Result (Observed)** |
|---|---|---|---|---|---|---|
| AUTH-01 | Registration | Register with valid email, password, and required profile fields | Guest | Account created, welcome email dispatched (best-effort), user logged in, session state initialized | **PASS** | `register.component.spec.ts` (5/5 passed), `auth.service.spec.ts` (8/8 passed), backend `auth.service.spec.ts` (16/16 passed) |
| AUTH-02 | Registration | Register with already-used email or invalid email format | Guest | Inline validation or API 409/400 error shown | **PASS** | `register.component.spec.ts` (5/5 passed) & backend `auth.service.spec.ts` (16/16 passed) |
| AUTH-03 | Login & Session | Sign in with valid credentials, Remember me, zoneless CDR update, and restore/discard JWT | Guest | JWT stored (`localStorage`/`sessionStorage`), UI updates immediately in zoneless mode, and session restores/expires cleanly | **PASS** | `login.component.spec.ts` (14/14 passed), `auth.interceptor.spec.ts` (3/3 passed), `auth.service.spec.ts` (8/8 passed) |
| AUTH-04 | Login | Sign in with wrong password or unknown email | Guest | Error alert displayed; no token stored | **PASS** | `login.component.spec.ts` (14/14 passed) & backend `auth.service.spec.ts` (16/16 passed) |
| AUTH-05 | Forgot Password | Request 6-digit reset code, enter code + new password (with zoneless CDR update) | Guest | Reset email sent; UI transitions cleanly and valid code updates password | **PASS** | `login.component.spec.ts` (14/14 passed) & backend `auth.service.spec.ts` (16/16 passed) |
| AUTH-06 | Forced Password Change | Login when `mustChangePassword` is flagged | Flagged User | Redirected to `/change-password` until updated | **PASS** | `change-password.component.spec.ts` (3/3 passed) |
| AUTH-07 | Route Guards | Access `/admin/*`, `/organizer/*`, `/staff/*`, `/hub`, `/profile` | Guest / Any | Guards allow/redirect by role and auth state | **PASS** | `auth.guards.spec.ts` (9/9 passed) |
| AUTH-08 | Navbar Auth State | Render guest Sign in/Register vs. authenticated profile & logout | Guest / Auth | Navbar reflects auth state and triggers logout | **PASS** | `navbar.component.spec.ts` (3/3 passed) |
| AUTH-09 | Profile & Avatar | Update profile details, avatar, and `/profile/:ticketCode` | Authenticated | Profile & ticket view load and persist changes | **PASS** | `user_profile.component.spec.ts` (30/30 passed) |

## 2. Public Events Directory & RSVP (`/events`, `/events/:idOrSlug`)

| **ID** | **Feature** | **Test Scenario** | **Role** | **Expected Result** | **Status** | **Actual Result (Observed)** |
|---|---|---|---|---|---|---|
| EVT-01 | Events Directory | Browse `/events`, search keyword, filter by category, sort (date, title, available spots), exclude archived events, paginate | Guest / Any | Matching active published events displayed and sorted accurately; search/filter reset works | **PASS** | `events.component.spec.ts` (17/17 passed) & backend `events.service.spec.ts` (38/38 passed) |
| EVT-02 | Event Details | Open `/events/:idOrSlug` and view schedule, speakers, metadata, and post-RSVP ticket link | Guest / Any | Displays event details, booths, RSVP state, and direct ticket/pass link | **PASS** | `event-details.component.spec.ts` (13/13 passed) & backend `events.service.spec.ts` (38/38 passed) |
| EVT-03 | RSVP & Capacity | Register/RSVP for an event (including re-registering after a cancelled ticket), send QR confirmation email, generate short ticket code, reject at capacity | Authenticated | Ticket created with unique short code, QR confirmation email sent, re-registration allowed for cancelled tickets, full capacity rejected | **PASS** | `attendee-rsvp.service.spec.ts` (4/4 passed), `ticket-qr.service.spec.ts` (4/4 passed), backend `registrations.service.spec.ts` (28/28 passed), `ticket-qr.spec.ts` (2/2 passed) |
| EVT-04 | Un-RSVP | Cancel existing RSVP from event details; reject cancellation if event is archived | Registered | Active registration cancelled (`400` if archived), spot freed, and RSVP UI state updates immediately | **PASS** | `attendee-rsvp.service.spec.ts` (4/4 passed) & backend `registrations.service.spec.ts` (28/28 passed) |
| EVT-05 | Event Submission | Submit an event from `/hub` (or `/attendee/history` redirect) | Authenticated | Event submitted with Pending approval status | **PASS** | Manual QA verified (user-confirmed) |

## 3. Attendee Hub, Progress & Achievements (`/hub`)

| **ID** | **Feature** | **Test Scenario** | **Role** | **Expected Result** | **Status** | **Actual Result (Observed)** |
|---|---|---|---|---|---|---|
| HUB-01 | Event History, Search & Filters | View, search, and filter attending and organizing events in `/hub` (and `/attendee/history` redirect) | Authenticated | Accurate attendance status, ticket codes, and search/status filtering for attending and organizing tabs | **PASS** | `hub.component.spec.ts` (18/18 passed) & `history.component.spec.ts` (7/7 passed) |
| HUB-02 | Checkpoint Progress | View booth/station progress for an active event | Attendee | Displays completed vs. remaining required booths | **PASS** | `stamp-card.component.spec.ts` (7/7 passed) & backend `registrations.service.spec.ts` (28/28 passed) |
| HUB-03 | Achievement & Certificate Modal | Open certificate viewer from celebration/confetti dialog and replay after `IN_PROGRESS` | Eligible Attendee | Confetti modal opens, keeps achievement state, and opens viewer | **PASS** | `event-details.component.spec.ts` (13/13 passed) |
| HUB-04 | Event Hub Card Actions & Rejected Controls | Keep View Pass, Full Details, and Cancel RSVP on a single row; show Resubmit & Delete (with confirmation modal) and hide Guests/Scanner on rejected organizing cards | Authenticated / Organizer | Attending actions fit cleanly on one row with narrow-viewport fallback; rejected cards can Resubmit or Delete | **PASS** | `hub.component.spec.ts` (18/18 passed) & frontend `npm run build` passed |

## 4. Certificates & Public Verification (`/organizer/events/:eventId/certificate`, `/certificates/verify/:certificateCode`)

| **ID** | **Feature** | **Test Scenario** | **Role** | **Expected Result** | **Status** | **Actual Result (Observed)** |
|---|---|---|---|---|---|---|
| CERT-01 | Certificate Setup | Configure certificate template, title, and required booths | Organizer | Configuration saves and reflects in eligibility | **PASS** | `event-certificate.component.spec.ts` (4/4 passed) & `event-certificate-card.component.spec.ts` (3/3 passed) |
| CERT-02 | Certificate Issuance & Locking | Eligible attendee earns/generates certificate; lock existing certificate if new required booth is added to a live event | Attendee | Certificate record created with unique `certificateCode`; locks until newly added required booth is scanned | **PASS** | Backend `certificates.service.spec.ts` (14/14 passed) & `certificates.controller.spec.ts` (4/4 passed) |
| CERT-03 | Public Verification | Open `/certificates/verify/:certificateCode` with valid or invalid code | Public | Valid code shows certificate; invalid or locked code shows not-found state | **PASS** | Manual QA verified (user-confirmed) & backend `certificates.service.spec.ts` (14/14 passed) |
| CERT-04 | Event Wizard Certificate Upload | Optionally upload a PDF/PNG/JPG certificate template (`<=8MB`) in Event Wizard Step 1, preview in Step 5, and upload after event creation (with safe retry on failure) | Organizer | Valid file previews and uploads via `/certificate-template/background` after event creation; retry avoids duplicate event creation | **PASS** | `event-wizard.component.spec.ts` (19/19 passed) & frontend `npm run build` passed |

## 5. Organizer Workspace & Event Management (`/organizer/dashboard`, `/organizer/events/:eventId/*`)

| **ID** | **Feature** | **Test Scenario** | **Role** | **Expected Result** | **Status** | **Actual Result (Observed)** |
|---|---|---|---|---|---|---|
| ORG-01 | Organizer Dashboard & Wizard | Create event via wizard, view dashboard, edit/resubmit rejected events | Organizer | Event created as Pending; edits/resubmission work | **PASS** | `dashboard.component.spec.ts` (17/17 passed), `event-wizard.component.spec.ts` (19/19 passed), `organizer-events.service.spec.ts` (14/14 passed) |
| ORG-02 | Overview, Stream, Stats & Shell | View `/overview`, `/stream`, stats, and shell navigation | Organizer | Metrics, live stream, and shell tabs render accurately | **PASS** | `event-overview.component.spec.ts` (9/9 passed), `event-stream.component.spec.ts` (5/5 passed), `event-stats.component.spec.ts` (4/4 passed), `event-shell.component.spec.ts` (3/3 passed) |
| ORG-03 | Stations & Booths | Create, edit, and manage stations/sub-booths in `/stations` | Organizer | Booths and sub-booths persist with checkpoint IDs | **PASS** | `event-stations.component.spec.ts` (9/9 passed), `event-booths-section.component.spec.ts` (4/4 passed), `category-tag-selector.component.spec.ts` (8/8 passed) |
| ORG-04 | Registrants & Guest CSV Import | View `/guests`, toggle check-ins, cancel/restore, import CSV/XLSX guests with unified QR email attachments | Organizer | Guest list, CSV/XLSX import, unified QR invitation emails, and capacity checks work | **PASS** | `registrants.component.spec.ts` (13/13 passed), `guest-invitation-mailer.service.spec.ts` (5/5 passed), `ticket-qr.spec.ts` (2/2 passed), backend `events.service.spec.ts` (38/38 passed) |
| ORG-05 | Staffing & Co-Organizers | Invite co-organizers/staff and manage booth vs. all-scanner permissions | Organizer | Invitations and role scoping persist | **PASS** | `event_settings.component.spec.ts` (8/8 passed) & backend `events.service.spec.ts` (38/38 passed) |
| ORG-06 | Rejected Event Resubmit, Delete & No-Archive | Explicitly resubmit (`PATCH /events/:id/resubmit`) or delete a rejected event from Hub or Overview; block archiving rejected events in backend, Event Settings, and Admin review modal | Organizer / Admin | Rejected event returns to Pending on resubmit or soft-deletes; archiving rejected events returns 400 and Archive UI is hidden unless already archived | **PASS** | Backend `events.service.spec.ts` (38/38 passed), `events.controller.spec.ts` (10/10 passed), `organizer-events.service.spec.ts` (14/14 passed), `event-overview.component.spec.ts` (9/9 passed), `event_settings.component.spec.ts` (8/8 passed) |

## 6. Checkpoints, QR Scanning & Face ID (`/organizer/events/:eventId/scanner`, `/staff/scanner`)

| **ID** | **Feature** | **Test Scenario** | **Role** | **Expected Result** | **Status** | **Actual Result (Observed)** |
|---|---|---|---|---|---|---|
| SCAN-01 | Staff & Organizer Scanner | Resolve assigned station, switch stations, scan QR / ticket code / Face ID descriptor | Staff / Organizer | Checkpoint scan recorded and active station remembered | **PASS** | `scanner.component.spec.ts` (18/18 passed), `event-scanner.component.spec.ts` (10/10 passed), `http-scanner-api.spec.ts` (7/7 passed), `mock-scanner-api.spec.ts` (7/7 passed), `scanner-camera.service.spec.ts` (5/5 passed), backend `checkpoints.service.spec.ts` (35/35 passed) |
| SCAN-02 | Ticket & Role Authorization | Verify ticket lookup by owner, admin, organizer, or assigned staff | Staff / Organizer | Authorized roles succeed; unrelated users get `ForbiddenException` | **PASS** | Backend `registrations.service.spec.ts` (28/28 passed) & `checkpoints.service.spec.ts` (35/35 passed) |
| SCAN-03 | Face ID Enrollment & Removal | Register 128-float face descriptor, check status, and remove face data | Attendee / Staff | Valid 128-float descriptor saved; invalid rejected; removal clears data | **PASS** | `face-id.service.spec.ts` (frontend 12/12 passed) & backend `face-id.service.spec.ts` (9/9 passed) |

## 7. Admin Console (`/admin/dashboard`, `/admin/users`, `/admin/users/:userId`)

| **ID** | **Feature** | **Test Scenario** | **Role** | **Expected Result** | **Status** | **Actual Result (Observed)** |
|---|---|---|---|---|---|---|
| ADM-01 | Event Review & Dashboard | Approve/reject Pending events on `/admin/dashboard` | Admin | Only admins can review; `approval_status` updates | **PASS** | Frontend `admin/dashboard/dashboard.component.spec.ts` (5/5 passed) & backend `events.service.spec.ts` (38/38 passed) |
| ADM-02 | User Management & Hard Delete | Manage users, roles, password reset flag, and permanent delete | Admin | User updates/deletions persist and clean up dependent data | **PASS** | Backend `admin-users.service.spec.ts` (9/9 passed); frontend UI Manual QA verified (user-confirmed) |
| ADM-03 | Admin Console Button & Tab Prominence | Display Event review / Users pill tabs, View public events primary CTA, and secondary/danger action buttons with clear borders and focus states | Admin | Navigation tabs and action buttons stand out clearly from static date metadata | **PASS** | `admin/dashboard/dashboard.component.spec.ts` (5/5 passed) & frontend `npm run build` passed |

## 8. Mail, Health & App Shell (`mail`, `health`, `app`)

| **ID** | **Feature** | **Test Scenario** | **Role** | **Expected Result** | **Status** | **Actual Result (Observed)** |
|---|---|---|---|---|---|---|
| SYS-01 | Mail Providers & QR Email Dispatch | Verify SMTP / Apps Script HTTPS (`MAIL_DRIVER=apps-script`) mail delivery, unified QR attachments, and test/invite/welcome/RSVP emails | System / Admin | Connection verified; Apps Script & SMTP providers handle success/error responses cleanly; QR PNGs attach reliably | **PASS** | Backend `mail.controller.spec.ts` (5/5 passed), `mail.service.spec.ts` (7/7 passed), `apps-script-mail.provider.spec.ts` (4/4 passed), `ticket-qr.spec.ts` (2/2 passed) |
| SYS-02 | Health & Root Endpoints | Check DB health endpoint and root app | Public | Returns `ok` when DB healthy, `503` degraded when unhealthy | **PASS** | Backend `health.controller.spec.ts` (3/3 passed), `app.controller.spec.ts` (1/1 passed), frontend `app.component.spec.ts` (2/2 passed), `bottom-nav.component.spec.ts` (1/1 passed) |
