# Checkpoint API Specification

**Backend REST API Specification & Endpoint Reference**
**Architecture:** NestJS 12 (Express adapter) · TypeScript · PostgreSQL (Supabase) · Prisma ORM
**Version:** v1 (`/api/v1`)

---

## 1. Global API Overview

### 1.1 Base URLs

| Environment | Base URL | Health Check URL |
|---|---|---|
| **Local Development** | `http://localhost:5000/api/v1` | `http://localhost:5000/health` |
| **Staging / Dev** | `https://ilt-checkpoint-dev.onrender.com/api/v1` | `https://ilt-checkpoint-dev.onrender.com/health` |
| **Production** | `https://ilt-checkpoint-prod.onrender.com/api/v1` | `https://ilt-checkpoint-prod.onrender.com/health` |

> **Note:** `main.ts` registers a global prefix of `api/v1` with `health` excluded, and configures `express.json` / `express.urlencoded` body limits of `15mb` with CORS enabled.

### 1.2 Authentication & Security

Protected endpoints are guarded by `JwtAuthGuard` (or parse the `Authorization` header directly on `GET /api/v1/auth/me` and optional preview on `GET /api/v1/events/:idOrSlug`) using a signed JSON Web Token (7-day expiration):

```http
Authorization: Bearer <JWT_TOKEN>
```

#### Password Reset Enforcement (`mustChangePassword`)
Accounts provisioned via guest import or organizer/staff invitations start with `mustChangePassword: true`. While `mustChangePassword` is `true`, `JwtAuthGuard` rejects all guarded endpoints with `403 Forbidden` (`"You must change your password first"`) except `POST /api/v1/auth/change-password`, which carries `@AllowPasswordReset()`.

#### Roles & Dynamic Access Control
The database `UserRole` enum defines `USER`, `ADMIN`, `ATTENDEE`, `STAFF`, and `ORGANIZER`.

- **`ADMIN`**: Global system administrator with unrestricted access to admin user management, event approval/rejection, hard deletion, and all events/checkpoints.
- **Event Organizers & Co-Organizers**: Evaluated dynamically per event via `Event.organizerId` (primary owner) or `EventOrganizer` assignments (co-organizers).
- **Event & Checkpoint Staff**: Evaluated dynamically per event/station via `EventStaff` (`ALL_SCANNERS`) or `CheckpointStaff` (`SPECIFIC_BOOTH`, which also grants access to child sub-booths).
- **Attendees / Public**: Regular accounts (`USER` / `ATTENDEE`) or unauthenticated visitors for public event discovery, RSVP registration, and certificate verification.

### 1.3 Standard Request Headers

```http
Content-Type: application/json
Accept: application/json
```

File upload endpoints (`guests/preview-file`, `guests/import-users`, `certificate-template/background`) accept `multipart/form-data`.

### 1.4 Response & Error Conventions

#### Standard JSON Success Envelopes
Most JSON endpoints return:

```json
{
  "success": true,
  "data": {}
}
```

Delete and action-only endpoints omit `data` and return:

```json
{
  "success": true,
  "message": "Operation completed successfully"
}
```

> **Endpoint Exceptions:** `GET /health`, `GET/POST/DELETE /profile/face*`, `GET/POST /mail/*`, and binary file/PDF endpoints return specialized payloads or raw binary streams (documented per endpoint).

#### Standard NestJS Error Response
Unhandled validation, auth, permission, conflict, and missing-resource exceptions follow NestJS's standard HTTP exception shape:

```json
{
  "statusCode": 400,
  "message": "Specific explanation of the failure condition",
  "error": "Bad Request"
}
```

#### Structured Scan Error Envelope (`POST /checkpoints/:boothId/scan`)
Scanner station errors return structured scan metadata alongside the HTTP status:

```json
{
  "success": false,
  "statusCode": 409,
  "error": "DUPLICATE_SCAN",
  "message": "Attendee has already checked in at this checkpoint.",
  "data": {
    "scanResult": "DUPLICATE",
    "scannedAt": "2026-11-15T08:15:10.000Z",
    "firstScannedAt": "2026-11-15T08:14:22.000Z"
  }
}
```

### 1.5 HTTP Status Codes

| Status Code | Meaning | Usage Scenario |
|---|---|---|
| `200 OK` | Request Succeeded | `GET`, `PATCH`, `PUT`, `DELETE`, plus `POST /checkpoints/:boothId/scan` and `POST /profile/face`. |
| `201 Created` | Resource Created | Default status for `POST` endpoints creating tokens, events, checkpoints, registrations, or assignments. |
| `400 Bad Request` | Validation / State Error | Missing/invalid fields, invalid file format, past start date, capacity exceeded, or cancelled ticket scan. |
| `401 Unauthorized` | Authentication Failed | Missing, invalid, or expired Bearer JWT, inactive user, or invalid credentials. |
| `403 Forbidden` | Permission Denied | Insufficient role/event permissions, `mustChangePassword` lock, or locked certificate access. |
| `404 Not Found` | Resource Missing | Event, checkpoint, user, ticket code, certificate code, or Face ID match not found. |
| `409 Conflict` | State Conflict | Duplicate email registration (`register` / `registrations`), duplicate single-scan check-in, or active cooldown. |
| `429 Too Many Requests` | Rate Limited | Exceeded throttle limit on `POST /profile/face` (5 requests / 60s). |
| `500 Internal Server Error` | Server Error | Mail dispatch failure or unhandled backend exception. |
| `503 Service Unavailable` | Dependency Down | Database disconnected (`GET /health`) or mail provider unavailable during password reset. |

---

## 2. Health & Service Root

### 2.1 API Root Greeting
- **URL:** `GET /api/v1`
- **Access Control:** Public
- **Success Response (`200 OK`):** Plain text `"Hello World!"`

### 2.2 Health Check
Checks database connectivity via `PrismaService.isHealthy()`. Excluded from the `/api/v1` prefix.

- **URL:** `GET /health`
- **Access Control:** Public
- **Success Response (`200 OK`):**

```json
{
  "status": "ok",
  "timestamp": "2026-12-04T13:51:42.000Z",
  "database": "connected"
}
```

- **Degraded Response (`503 Service Unavailable`):** Returns `"status": "degraded"` and `"database": "disconnected"`.

---

## 3. Authentication, Profiles & Password Management (`/auth`)

### 3.1 User Login
Authenticates an active user and issues a 7-day JWT.

- **URL:** `POST /api/v1/auth/login`
- **Access Control:** Public
- **Request Body:**

```json
{
  "email": "organizer@example.com",
  "password": "SecurePassword123!"
}
```

- **Success Response (`201 Created`):**

```json
{
  "success": true,
  "data": {
    "user": {
      "id": "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
      "email": "organizer@example.com",
      "fullName": "John Doe",
      "role": "ORGANIZER",
      "studentId": null,
      "affiliation": "College of Engineering",
      "avatarUrl": null,
      "mustChangePassword": false
    },
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

- **Errors:** `400` (missing email/password), `401` (invalid credentials or inactive account).

### 3.2 Register Account
Creates a new `USER` account (`mustChangePassword: false`, default affiliation `"Attendee"` if omitted), dispatches a welcome email (best-effort), and returns a signed JWT. Password must be at least 8 characters.

- **URL:** `POST /api/v1/auth/register`
- **Access Control:** Public
- **Request Body:**

```json
{
  "fullName": "Alen Mikel Umandal",
  "email": "amc.umandal@gmail.com",
  "password": "SecurePassword123!",
  "studentId": "2023-01982-MN-0",
  "affiliation": "Department of Information Technology"
}
```

- **Success Response (`201 Created`):** Returns `{ "success": true, "data": { "user": { ... }, "token": "..." } }`.
- **Errors:** `400` (missing required fields or password < 8 chars), `409` (email already registered).

### 3.3 Get Current Authenticated User
Validates the `Authorization` header and returns the current user summary (`faceDescriptor` is never exposed).

- **URL:** `GET /api/v1/auth/me`
- **Access Control:** Authenticated
- **Success Response (`200 OK`):**

```json
{
  "success": true,
  "data": {
    "id": "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
    "email": "organizer@example.com",
    "fullName": "John Doe",
    "role": "ORGANIZER",
    "studentId": null,
    "affiliation": "College of Engineering",
    "avatarUrl": "data:image/png;base64,...",
    "mustChangePassword": false
  }
}
```

- **Errors:** `401` (missing, invalid, or expired token; inactive user).

### 3.4 Change Password
Updates the authenticated user's password and clears `mustChangePassword`. Accessible even when `mustChangePassword` is `true` (`@AllowPasswordReset()`).

- **URL:** `POST /api/v1/auth/change-password`
- **Access Control:** Authenticated (`JwtAuthGuard` + `@AllowPasswordReset()`)
- **Request Body:**

```json
{
  "currentPassword": "TempPassword123",
  "newPassword": "NewSecurePassword123!"
}
```

- **Success Response (`201 Created`):** Returns `{ "success": true, "data": { ...UserSummaryDto, "mustChangePassword": false } }`.
- **Errors:** `400` (missing fields, `< 8` chars, or new password matches current), `401` (incorrect current password).

### 3.5 Forgot Password
Generates a 6-digit verification code, emails it to the user (if active and not deleted), and returns a short-lived `resetToken` (15 minutes). Always returns `sent: true` for unknown/inactive emails to prevent account enumeration.

- **URL:** `POST /api/v1/auth/forgot-password`
- **Access Control:** Public
- **Request Body:** `{ "email": "user@example.com" }`
- **Success Response (`201 Created`):**

```json
{
  "success": true,
  "data": {
    "sent": true,
    "resetToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "expiresInMinutes": 15
  }
}
```

- **Errors:** `400` (missing email), `503` (mail service failed to send).

### 3.6 Reset Password
Verifies the 6-digit code and `resetToken`, sets a new password (min 8 chars, must differ from current), and clears `mustChangePassword`.

- **URL:** `POST /api/v1/auth/reset-password`
- **Access Control:** Public
- **Request Body:**

```json
{
  "email": "user@example.com",
  "code": "482910",
  "resetToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "newPassword": "NewSecurePassword123!"
}
```

- **Success Response (`201 Created`):** `{ "success": true, "data": { "message": "Password reset successfully." } }`
- **Errors:** `400` (invalid/expired token or code, password `< 8` chars, reused token, or same password).

### 3.7 Update Avatar
Sets or clears the user's profile avatar image (`data:image/(png|jpeg|webp);base64,...`, max `300,000` characters, or `null` to remove).

- **URL:** `PATCH /api/v1/auth/me/avatar`
- **Access Control:** Authenticated (`JwtAuthGuard`)
- **Request Body:** `{ "avatarUrl": "data:image/png;base64,iVBORw0KGgo..." }` (or `{ "avatarUrl": null }`)
- **Success Response (`200 OK`):** `{ "success": true, "data": { "avatarUrl": "data:image/png;base64,..." } }`
- **Errors:** `400` (`avatarUrl` omitted, too large, or unsupported format).

### 3.8 Saved Registration Profiles
Allows attendees to store reusable RSVP presets.

- **`GET /api/v1/auth/profiles`** (`JwtAuthGuard`): Lists user's saved profiles ordered by `isDefault` desc, `createdAt` desc.
- **`POST /api/v1/auth/profiles`** (`JwtAuthGuard`): Creates a saved profile (if `isDefault: true`, clears `isDefault` on existing profiles).
  - Request Body: `{ "profileName": "School ID", "fullName": "Alen Mikel Umandal", "studentId": "2023-01982-MN-0", "contactNumber": "09171234567", "affiliation": "CCS", "isDefault": true }`
- **`DELETE /api/v1/auth/profiles/:id`** (`JwtAuthGuard`): Deletes a saved profile owned by the current user (`{ "success": true, "message": "Profile removed successfully" }`).

---

## 4. Biometric Face ID Profile (`/profile`)

Client-side face embeddings (128-dimension finite float vectors from `@vladmandic/face-api`) are stored on the `User` record for 1:N checkpoint verification. Raw `faceDescriptor` arrays are never returned by any API endpoint.

### 4.1 Get Face ID Status
- **URL:** `GET /api/v1/profile/face-status`
- **Access Control:** Authenticated (`JwtAuthGuard`)
- **Success Response (`200 OK`):** `{ "registered": true }`

### 4.2 Register / Update Face ID
- **URL:** `POST /api/v1/profile/face`
- **Access Control:** Authenticated (`JwtAuthGuard`, `ThrottlerGuard`: max 5 requests per 60 seconds, `ValidationPipe` whitelist)
- **Request Body:** `{ "descriptor": [0.012, -0.045, "... (128 finite numbers total)"] }`
- **Success Response (`200 OK`):**

```json
{
  "success": true,
  "message": "Face ID registered successfully",
  "registeredAt": "2026-11-15T07:45:00.000Z"
}
```

- **Errors:** `400` (not an array of 128 finite numbers), `429` (rate limit exceeded).

### 4.3 Remove Face ID
Clears `faceDescriptor` (`[]`) and sets `faceRegisteredAt` to `null`.

- **URL:** `DELETE /api/v1/profile/face`
- **Access Control:** Authenticated (`JwtAuthGuard`)
- **Success Response (`200 OK`):** `{ "success": true, "message": "Face ID removed successfully" }`

---

## 5. Admin User Management (`/admin/users`)

All endpoints in this group require `JwtAuthGuard` and `user.role === 'ADMIN'`.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/v1/admin/users` | Lists all non-deleted users with event/ticket counts (`AdminUserListItemDto[]`). |
| `GET` | `/api/v1/admin/users/:id` | Retrieves full user details including `organizedEvents`, `staffedEvents` (with stations), and `tickets` (`AdminUserDetailDto`). |
| `PATCH` | `/api/v1/admin/users/:id` | Updates `isAdmin`, `isActive`, or `mustChangePassword` booleans. Prevents demoting or deactivating yourself. Returns `AdminUserDetailDto`. |
| `DELETE` | `/api/v1/admin/users/:id` | Permanently hard-deletes the user, their owned events, and scan logs they recorded inside a transaction. Cannot delete self. |

### `PATCH /api/v1/admin/users/:id` Request & Response
- **Request Body:** `{ "isAdmin": false, "isActive": true, "mustChangePassword": false }` (at least one boolean required)
- **Errors:** `400` (nothing to update, non-boolean flags, or self-demotion/deactivation), `403` (non-admin), `404` (user not found).

---

## 6. Event Management & Lifecycle (`/events`)

Organizer-submitted public events default to `approvalStatus: PENDING` until reviewed by an `ADMIN`. Private events (`is_private: true`) or `ADMIN`-created events default to `APPROVED`.

### 6.1 List Public Events
Lists all active, unarchived, public (`isPrivate: false`), `APPROVED` events ordered by `startDate` ascending.

- **URL:** `GET /api/v1/events`
- **Access Control:** Public
- **Success Response (`200 OK`):**

```json
{
  "success": true,
  "data": [
    {
      "id": "e2a1496a-04b3-4f98-904d-17bb27a7c501",
      "slug": "bsit-tech-summit-2026",
      "title": "BSIT Tech Summit 2026",
      "description": "Annual student technology conference and project showcase.",
      "category": "Conference",
      "categoryLabel": "Conference",
      "dateLabel": "Nov 15, 2026",
      "timeLabel": "8:00 AM - 5:00 PM",
      "venue": "Gymnasium, Main Campus",
      "spotsTotal": 500,
      "spotsTaken": 342,
      "status": "OPEN",
      "statusLabel": "Registration Open",
      "organizerName": "John Doe",
      "organizerId": "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
      "staffIds": ["c5f1190e-436d-4952-b8ec-f2323fcf912b"],
      "registeredUserIds": ["550e8400-e29b-41d4-a716-446655440000"],
      "tags": ["Keynote", "Tech"],
      "bannerImageUrl": null,
      "requireStudentId": false
    }
  ]
}
```

### 6.2 Get Event Categories Taxonomy
Returns standard event categories (`Conference`, `Hackathon`, `Workshop`, `Expo`, `Meetup`, `Seminar`, `Defense`, `Panel`, `General Assembly`, `Orientation`, `Club Fair`, `Tournament`, `Esports`, `Cultural`, `Concert`, `Social`) with `domain` and `suggestedTags`.

- **URL:** `GET /api/v1/events/categories`
- **Access Control:** Public

### 6.3 List My Events (Organizer / Staff / Admin)
Returns events where the user is primary organizer, co-organizer, event staff, or checkpoint staff (or all non-deleted active events for `ADMIN`).

- **URL:** `GET /api/v1/events/mine`
- **Access Control:** Authenticated (`JwtAuthGuard`)
- **Success Response (`200 OK`):** Array of `OrganizerEventDto` (snake_case event fields plus `checkpoints_count`, `admitted_count`, `organizers`, `schedule`, `speakers`).

### 6.4 List All Events for Admin Review
- **URL:** `GET /api/v1/events/admin`
- **Access Control:** Authenticated (`JwtAuthGuard`, `ADMIN` only)
- **Query Parameters:** `status` (optional: `PENDING`, `APPROVED`, or `REJECTED`)
- **Success Response (`200 OK`):** Array of `AdminEventDto` (extends `OrganizerEventDto` with `organizer_name` and `organizer_email`).

### 6.5 Get Event Details (by ID or Slug)
Retrieves full public event details including active `checkpoints`, `schedule`, `speakers`, `archivedAt`, and `bannerImageUrl`. Unapproved or archived events return `404` unless an `Authorization` token belonging to the event's organizer, co-organizer, or `ADMIN` is provided.

- **URL:** `GET /api/v1/events/:idOrSlug`
- **Access Control:** Public (optional Bearer preview)
- **Success Response (`200 OK`):** `EventDetailResponseDto`

### 6.6 Create Event
Creates an event and optionally provisions co-organizers (sending invitation emails to new accounts with `mustChangePassword: true`), `MAIN_ENTRY` entrances, `BOOTH` checkpoints, and staff assignments (`ALL_SCANNERS` or `SPECIFIC_BOOTH`).

- **URL:** `POST /api/v1/events`
- **Access Control:** Authenticated (`JwtAuthGuard`)
- **Request Body:**

```json
{
  "name": "BSIT Tech Summit 2026",
  "description": "Annual student technology conference and project showcase.",
  "venue": "Gymnasium, Main Campus",
  "starts_at": "2026-11-15T08:00:00.000Z",
  "ends_at": "2026-11-15T17:00:00.000Z",
  "capacity": 500,
  "allow_walk_ins": true,
  "require_student_id": false,
  "is_private": false,
  "category": "Conference",
  "tags": ["Keynote", "Tech"],
  "banner_image_url": null,
  "organizerEmails": ["coorg@example.com"],
  "entrances": [
    {
      "name": "Main Entrance Gate A",
      "location": "Lobby",
      "allowMultipleScans": false
    }
  ],
  "booths": [
    {
      "name": "AI Innovation Booth",
      "location": "Hall B",
      "allowMultipleScans": true,
      "requireMainEntry": false,
      "requiredForCertification": true
    }
  ],
  "staffAssignments": [
    {
      "email": "scanner@example.com",
      "accessLevel": "SPECIFIC_BOOTH",
      "checkpointName": "AI Innovation Booth"
    }
  ],
  "schedule": [
    {
      "id": "sch-1",
      "day": 1,
      "time": "09:00 AM",
      "title": "Opening Keynote",
      "description": "Welcome",
      "type": "KEYNOTE",
      "location": "Main Hall"
    }
  ],
  "speakers": [
    {
      "name": "Jane Doe",
      "role": "CTO",
      "company": "TechCorp",
      "topic": "Future of AI"
    }
  ]
}
```

- **Success Response (`201 Created`):** Returns `{ "success": true, "data": OrganizerEventDto }`.
- **Errors:** `400` (missing title/venue, invalid date range, start date not in future, capacity < 1).

### 6.7 Update Event
Updates mutable event details and/or syncs `organizerEmails`. If a non-admin organizer edits a `REJECTED` event, its `approvalStatus` automatically resets to `PENDING` for re-review.

- **URL:** `PATCH /api/v1/events/:eventId`
- **Access Control:** Authenticated (`JwtAuthGuard`, organizer, co-organizer, or `ADMIN`)
- **Request Body (`UpdateEventDto`):** Any subset of `name`, `description`, `venue`, `starts_at`, `ends_at`, `capacity`, `allow_walk_ins`, `require_student_id`, `is_private`, `category`, `tags`, `banner_image_url`, `schedule`, `speakers`, `organizerEmails`.
- **Errors:** `400` (capacity lower than active registrations, invalid dates), `403`, `404`.

### 6.8 Archive / Unarchive Event
- **URL:** `PATCH /api/v1/events/:eventId/archive`
- **Access Control:** Authenticated (`JwtAuthGuard`, organizer, co-organizer, or `ADMIN`)
- **Request Body:** `{ "archived": true }` (defaults to `true` if omitted)
- **Success Response (`200 OK`):** `{ "success": true, "data": OrganizerEventDto }`
- **Errors:** `400` (rejected events cannot be archived).

### 6.9 Resubmit Rejected Event
Transitions a `REJECTED` event back to `PENDING` (`reviewedAt: null`, clears `reviewedBy`) for admin re-review.

- **URL:** `PATCH /api/v1/events/:eventId/resubmit`
- **Access Control:** Authenticated (`JwtAuthGuard`, organizer, co-organizer, or `ADMIN`)
- **Success Response (`200 OK`):** `{ "success": true, "data": OrganizerEventDto }`
- **Errors:** `400` (event is not in `REJECTED` status), `403`, `404`.

### 6.10 Review Event (Admin Approval)
- **URL:** `PATCH /api/v1/events/:eventId/review`
- **Access Control:** Authenticated (`JwtAuthGuard`, `ADMIN` only)
- **Request Body:** `{ "decision": "APPROVED" }` (`"APPROVED"` or `"REJECTED"`)
- **Success Response (`200 OK`):** `{ "success": true, "data": AdminEventDto }`

### 6.11 Delete Event (Soft & Hard)
- **`DELETE /api/v1/events/:eventId`** (`JwtAuthGuard`, primary organizer or `ADMIN`): Soft-deletes (`deletedAt = now`, `isActive = false`). Preserves tickets and scan logs.
- **`DELETE /api/v1/events/admin/:eventId`** (`JwtAuthGuard`, `ADMIN` only): Permanently deletes the event and cascaded data.

---

## 7. Event Registrants, Guest Import & Progress (`/events/:eventId/...`)

### 7.1 List Event Registrants
- **URL:** `GET /api/v1/events/:eventId/registrants`
- **Access Control:** Authenticated (`JwtAuthGuard`, accessible event organizer/staff/admin)
- **Success Response (`200 OK`):** Array of `EventRegistrantDto` (`id`, `event_id`, `attendee_id`, `full_name`, `email`, `ticket_id`, `registered_at`, `status`: `"Registered" | "Checked In" | "Cancelled"`).

### 7.2 Get All Registrants' Booth Stamp Progress
- **URL:** `GET /api/v1/events/:eventId/progress`
- **Access Control:** Authenticated (`JwtAuthGuard`, accessible event organizer/staff/admin)
- **Success Response (`200 OK`):** Array of `RegistrantProgressDto` (includes `ticketId`, `ticketCode`, `stamps`, `visitedCount`, `totalCount`, `percent`, `completed`, `certification`).

### 7.3 Manual Registrant Status Actions
- **`PATCH /api/v1/events/:eventId/registrants/:registrantId/check-in`** (`JwtAuthGuard`, accessible event user): Toggles ticket status between `REGISTERED` and `CHECKED_IN` (cannot toggle `CANCELLED`).
- **`PATCH /api/v1/events/:eventId/registrants/:registrantId/cancel`** (`JwtAuthGuard`, organizer/co-organizer/admin): Sets ticket status to `CANCELLED`.
- **`PATCH /api/v1/events/:eventId/registrants/:registrantId/restore`** (`JwtAuthGuard`, organizer/co-organizer/admin): Restores a `CANCELLED` ticket to `REGISTERED` (validates event `capacity`).

### 7.4 Preview Guest Import File
Parses headers and up to 3 sample data rows from a `.csv` or `.xlsx` upload before importing.

- **URL:** `POST /api/v1/events/:eventId/guests/preview-file`
- **Access Control:** Authenticated (`JwtAuthGuard`, organizer/co-organizer/admin)
- **Response Header:** `Cache-Control: no-store`
- **Request Body (`multipart/form-data`):** `file` (`.csv` or `.xlsx`, max `5 MiB`)
- **Success Response (`201 Created`):**

```json
{
  "success": true,
  "data": {
    "fileName": "guests.xlsx",
    "totalRows": 120,
    "detectedHeaders": ["First Name", "Last Name", "Email", "Affiliation"],
    "sampleRows": [
      ["Alex", "Guest", "guest@example.org", "Engineering"]
    ]
  }
}
```

### 7.5 Bulk Import Guest Users & Tickets
Imports up to `5,000` data rows from `.csv` or `.xlsx`. Creates `ATTENDEE` accounts (`mustChangePassword: true`), issues `REGULAR` `REGISTERED` tickets, and dispatches invitation emails with inline QR PNG attachments.

- **URL:** `POST /api/v1/events/:eventId/guests/import-users`
- **Access Control:** Authenticated (`JwtAuthGuard`, organizer/co-organizer/admin)
- **Response Header:** `Cache-Control: no-store`
- **Request Body (`multipart/form-data`):**
  - `file` (required): `.csv` or `.xlsx` file (max `5 MiB`). Default expected columns: `First Name`, `Last Name`, `Email`, optional `Affiliation`.
  - `mapping` (optional, JSON string or object): Custom column mapping (`hasHeaders`, `nameMode`: `'single' | 'split'`, `fullNameColumn`, `firstNameColumn`, `lastNameColumn`, `emailColumn`, `studentIdColumn`, `contactNumberColumn`, `affiliationColumn`).
  - `includeCredentials` (optional, `'true'`): Returns temporary passwords ONLY when `NODE_ENV` is `development` or `test` AND `GUEST_IMPORT_DEBUG_CREDENTIALS=true` (otherwise throws `403 Forbidden`).

- **Success Response (`201 Created`):**

```json
{
  "success": true,
  "data": {
    "created": [
      {
        "id": "550e8400-e29b-41d4-a716-446655440000",
        "email": "guest@example.org",
        "fullName": "Alex Guest",
        "ticketId": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
        "ticketCode": "CHK-48213907752",
        "emailStatus": "SENT"
      }
    ],
    "skipped": [
      { "row": 4, "email": "already@example.org", "reason": "email_already_registered_for_event" }
    ],
    "emailFailures": [],
    "summary": { "created": 1, "skipped": 1, "emailFailures": 0 }
  }
}
```

---

## 8. Event Staff, Co-Organizers & Live Analytics (`/events/...`)

### 8.1 Organizer Candidate Search & Management
- **`GET /api/v1/events/organizers/candidates?query=...`** (`JwtAuthGuard`): Searches active users by email/name (returns `[]` if `query.length < 2`, max 8 results).
- **`GET /api/v1/events/:eventId/organizers`** (`JwtAuthGuard`, accessible event users): Lists primary organizer (`isPrimary: true`) and co-organizers.
- **`POST /api/v1/events/:eventId/organizers`** (`JwtAuthGuard`, organizer/co-organizer/admin): Body `{ "email": "coorg@example.com" }`. Creates an `ORGANIZER` account and sends an invite email if the user does not exist yet.
- **`DELETE /api/v1/events/:eventId/organizers/:userId`** (`JwtAuthGuard`, organizer/co-organizer/admin): Removes a co-organizer (cannot remove primary organizer).

### 8.2 Event Staff Management
- **`GET /api/v1/events/:eventId/staff`** (`JwtAuthGuard`, accessible event users): Lists `ALL_SCANNERS` (`EventStaff`) and `SPECIFIC_BOOTH` (`CheckpointStaff`) assignments.
- **`POST /api/v1/events/:eventId/staff`** (`JwtAuthGuard`, organizer/co-organizer/admin):
  - Request Body: `{ "email": "staff@example.com", "accessLevel": "SPECIFIC_BOOTH", "checkpointId": "..." }` (`accessLevel` defaults to `ALL_SCANNERS`; user must already have an account or returns `404`).
- **`DELETE /api/v1/events/:eventId/staff/:userId`** (`JwtAuthGuard`, organizer/co-organizer/admin): Optional query `?checkpointId=...` removes only that booth assignment; otherwise deactivates all staff assignments for the user on that event.

### 8.3 Live Event Overview & Analytics
Returns real-time KPIs, hourly scan distribution, per-station traffic breakdown, and the 20 most recent scans.

- **URL:** `GET /api/v1/events/:eventId/live-overview`
- **Access Control:** Authenticated (`JwtAuthGuard`, accessible event users)
- **Success Response (`200 OK`):**

```json
{
  "success": true,
  "data": {
    "id": "e2a1496a-04b3-4f98-904d-17bb27a7c501",
    "organizerId": "a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11",
    "name": "BSIT Tech Summit 2026",
    "slug": "bsit-tech-summit-2026",
    "category": "Conference",
    "categoryLabel": "Conference",
    "capacity": 500,
    "venue": "Gymnasium, Main Campus",
    "startsAt": "2026-11-15T08:00:00.000Z",
    "endsAt": "2026-11-15T17:00:00.000Z",
    "kpis": {
      "totalRsvps": 342,
      "checkedInAttendees": 289,
      "attendanceRate": 85,
      "venueOccupancy": 58,
      "maxCapacity": 500,
      "activeStationsCount": 4,
      "totalVerifiedScans": 612
    },
    "hourlyFlow": [{ "hour": "8:00 AM", "scans": 124 }],
    "stationTraffic": [
      { "id": "9b1deb4d-...", "name": "Main Entrance Gate A", "type": "Main Entrance", "scans": 289, "percentage": 100 }
    ],
    "recentScans": [],
    "organizers": []
  }
}
```

### 8.4 Event Checkpoints, Scan Stream & CSV Export
- **`GET /api/v1/events/:eventId/checkpoints`** (`JwtAuthGuard`, accessible event users): Lists active checkpoints for the event (`EventCheckpointDto[]`).
- **`POST /api/v1/events/:eventId/checkpoints/:checkpointId/scan`** (`JwtAuthGuard`, accessible event users): Evaluates a QR `ticketCode` or 128-d `faceDescriptor` at the specified event checkpoint and returns `{ "success": true, "data": ScanResultDto }` (also auto-issues certificates when eligible).
- **`GET /api/v1/events/:eventId/scans`** (`JwtAuthGuard`, accessible event users): Returns recent scans (`RecentScanItemDto[]`). Query params: `stationId` (optional checkpoint UUID), `status` (`SUCCESS | DUPLICATE | WARNING_NO_MAIN_ENTRY | INVALID_TICKET`), `limit` (default `100`, max `500`).
- **`GET /api/v1/events/:eventId/scans/export`** (`JwtAuthGuard`, accessible event users): Returns `{ "success": true, "data": "Ticket Code,Attendee Name,Email,..." }` CSV text.

---

## 9. Checkpoints, Sub-Booths & Scanner Operations (`/checkpoints`)

All endpoints under `/api/v1/checkpoints` require `JwtAuthGuard`.

Checkpoint types: `MAIN_ENTRY`, `SESSION`, `BOOTH`, `EXIT`.
- **Cooldown:** Multi-scan checkpoints (`allowMultipleScans: true`) enforce a cooldown (defaults to `SCAN_COOLDOWN_SECONDS` or `30` seconds; `0` for single-scan stations).
- **Ticket Code Normalization:** Scanner endpoints accept raw ticket codes (`CHK-...`), `#CHK-...`, ticket URLs (`?code=...` or path segments), or JSON QR payloads (`{"ticketCode":"..."}`).

### 9.1 List Checkpoints
- **`GET /api/v1/checkpoints/my`**: Checkpoints explicitly assigned to the user via `CheckpointStaff` (including child sub-booths) or `EventStaff` (all checkpoints for `ADMIN`).
- **`GET /api/v1/checkpoints`**: Same as `/my`, plus checkpoints belonging to events the user owns or co-organizes.

### 9.2 Get Station Details
Returns checkpoint metadata, active `subBooths`, and `totalScans` (`SUCCESS` count).

- **URL:** `GET /api/v1/checkpoints/:boothId`
- **Access Control:** Authenticated (`JwtAuthGuard`, assigned staff, event organizer/co-organizer, or `ADMIN`)

### 9.3 Create Checkpoint
- **URL:** `POST /api/v1/checkpoints`
- **Access Control:** Authenticated (`JwtAuthGuard`, organizer, co-organizer, or `ADMIN`)
- **Request Body:**

```json
{
  "eventId": "e2a1496a-04b3-4f98-904d-17bb27a7c501",
  "name": "AI Innovation Booth",
  "location": "Hall B",
  "type": "BOOTH",
  "allowMultipleScans": true,
  "requireMainEntry": false,
  "requiredForCertification": true
}
```

- **Notes:** `type` defaults to `BOOTH`. `allowMultipleScans` defaults to `true` for `BOOTH` and `false` otherwise. `requiredForCertification` applies only to `BOOTH` and `SESSION`.

### 9.4 Create Sub-Booth
Creates a child `BOOTH` under a parent `BOOTH` (`parent.parentId` must be `null`). Inherits `requireMainEntry` and default `location` / `allowMultipleScans` from parent.

- **URL:** `POST /api/v1/checkpoints/:boothId/sub-booths`
- **Access Control:** Authenticated (`JwtAuthGuard`, organizer, co-organizer, or `ADMIN`)
- **Request Body:** `{ "name": "Robotics Demo Table", "location": "Hall B - Corner", "allowMultipleScans": true, "requiredForCertification": false }`

### 9.5 Update & Delete Checkpoint
- **`PATCH /api/v1/checkpoints/:boothId`**: Updates `name`, `location`, `type`, `allowMultipleScans`, `requireMainEntry`, or `requiredForCertification`. Updating `requireMainEntry` on a parent booth cascades to its sub-booths.
- **`DELETE /api/v1/checkpoints/:boothId`**: Soft-deletes the checkpoint and any child sub-booths (`deletedAt = now`, `isActive = false`). Returns `400` if `type === 'MAIN_ENTRY'`.

### 9.6 Process QR or Face ID Scan (Scanner Station)
Primary scanner endpoint supporting both QR `ticketCode` and 128-d `faceDescriptor` (Euclidean distance threshold `0.45`). Automatically computes booth stamp progress and triggers certificate auto-issuance when all required booths are completed.

- **URL:** `POST /api/v1/checkpoints/:boothId/scan`
- **Access Control:** Authenticated (`JwtAuthGuard`, assigned station staff, event organizer/co-organizer, or `ADMIN`)
- **Request Body (`ScanRequestBodyDto`):**

```json
{
  "ticketCode": "CHK-48213907752",
  "deviceInfo": "Scanner Station #1 - iPad Safari",
  "notes": "",
  "cooldownSeconds": 30
}
```
*(Or `{ "faceDescriptor": [ ...128 floats... ], "deviceInfo": "..." }` for Face ID verification.)*

- **Success Response (`200 OK` - Valid Scan or `WARNING_NO_MAIN_ENTRY`):**

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Check-in successful",
  "data": {
    "scanResult": "SUCCESS",
    "message": "Check-in successful",
    "scannedAt": "2026-11-15T08:14:22.000Z",
    "firstScannedAt": null,
    "checkpoint": {
      "id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
      "name": "Main Entrance Gate A",
      "type": "MAIN_ENTRY"
    },
    "attendee": {
      "fullName": "Alen Mikel Umandal",
      "studentId": "2023-01982-MN-0",
      "ticketType": "STUDENT",
      "ticketCode": "CHK-48213907752"
    },
    "cooldownSeconds": 0,
    "verificationMethod": "QR",
    "progress": {
      "visitedCount": 1,
      "totalCount": 3,
      "percent": 33,
      "completed": false,
      "certification": {
        "requiredVisitedCount": 1,
        "requiredTotalCount": 2,
        "requiredPercent": 50,
        "hasRequiredBooths": true,
        "eligible": false
      }
    }
  }
}
```

- **Structured Error Responses:**
  - `400 Bad Request` (`TICKET_CANCELLED`): Ticket registration was cancelled.
  - `404 Not Found` (`INVALID_TICKET` / `FACE_NOT_MATCHED`): Ticket invalid/for another event, or face not matched.
  - `409 Conflict` (`DUPLICATE_SCAN` / `COOLDOWN_ACTIVE`): Duplicate scan on single-scan checkpoint, or multi-scan cooldown still active (`cooldownActive: true`, `cooldownRemainingSeconds`).

### 9.7 Get Attendee Scan History
Returns all attendance logs for a given ticket code ordered newest-first.

- **URL:** `GET /api/v1/checkpoints/attendees/:ticketCode/history`
- **Access Control:** Authenticated (`JwtAuthGuard`, ticket owner, event organizer/staff, or `ADMIN`; unknown codes are `ADMIN`-only).

---

## 10. Attendee Registrations & Stamp Progress (`/registrations`)

### 10.1 Public Event RSVP Registration
Issues a `STUDENT` ticket with a Luhn-checked `CHK-###########` code and `qrPayload`, and dispatches a ticket confirmation email with an embedded QR code (best-effort). Validates event approval status (`APPROVED`), non-archived status, optional `requireStudentId`, active duplicate `(eventId, email)` (allows re-registering if the prior ticket was `CANCELLED`), and `capacity`.

- **URL:** `POST /api/v1/registrations`
- **Access Control:** Public
- **Request Body:**

```json
{
  "eventId": "e2a1496a-04b3-4f98-904d-17bb27a7c501",
  "fullName": "Alen Mikel Umandal",
  "email": "amc.umandal@gmail.com",
  "studentId": "2023-01982-MN-0",
  "userId": "550e8400-e29b-41d4-a716-446655440000"
}
```

- **Success Response (`201 Created`):**

```json
{
  "success": true,
  "data": {
    "ticketCode": "CHK-48213907752",
    "qrPayload": "CHK-48213907752",
    "attendeeName": "Alen Mikel Umandal",
    "eventId": "e2a1496a-04b3-4f98-904d-17bb27a7c501",
    "status": "REGISTERED"
  }
}
```

- **Errors:** `400` (missing required fields, archived event, missing required student ID, full capacity), `404` (event not found/not approved), `409` (email already registered).

### 10.2 Authenticated Attendee Ticket & Progress Endpoints

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/v1/registrations/me` | `JwtAuthGuard` | Returns the user's most recent non-cancelled, non-deleted event ticket profile (`TicketProfileDto`), or a `PENDING` fallback profile if no active ticket exists. |
| `GET` | `/api/v1/registrations/mine` | `JwtAuthGuard` | Lists all active (non-cancelled) RSVPs (`AttendeeRsvpDto[]`, includes `archivedAt`) matching the user's `userId` or `email`. |
| `PATCH` | `/api/v1/registrations/:ticketCode/cancel` | `JwtAuthGuard` | Cancels the attendee's own ticket (or any ticket for `ADMIN`). Rejects with `400` if already cancelled or if the event is archived. Returns `AttendeeRsvpDto`. |
| `GET` | `/api/v1/registrations/event/:eventIdOrSlug/progress` | `JwtAuthGuard` | Returns `TicketProgressDto` for the authenticated user's active ticket at the event, or `null` if not registered. |
| `GET` | `/api/v1/registrations/:ticketCode/progress` | `JwtAuthGuard` | Returns `TicketProgressDto` (stamps + certification eligibility) for the ticket owner, event staff/organizers, or `ADMIN`. |
| `GET` | `/api/v1/registrations/:ticketCode` | `JwtAuthGuard` | Returns `TicketProfileDto` for the ticket owner, event staff/organizers, or `ADMIN`. |

---

## 11. Certificates & Public Verification

Certificates are generated as PDFs using `pdf-lib` once an attendee visits all checkpoints marked `requiredForCertification: true` and the event has an `ACTIVE` certificate template. If an organizer later adds a new required booth to a live event, previously issued certificates become locked until the new booth is visited.

### 11.1 Organizer Certificate Template Management
All template management endpoints require `JwtAuthGuard` and organizer, co-organizer, or `ADMIN` permissions on `:eventId`.

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/v1/events/:eventId/certificate-template` | Returns `OrganizerCertificateTemplateDto` (`NOT_CONFIGURED`, `DRAFT`, or `ACTIVE`, field layout `config`, `issuedCount`, `requiredBoothsCount`). |
| `GET` | `/api/v1/events/:eventId/certificate-template/background` | Streams raw uploaded template file (`application/pdf`, `image/png`, or `image/jpeg`) with `Cache-Control: no-store`. |
| `POST` | `/api/v1/events/:eventId/certificate-template/background` | Uploads template background via `multipart/form-data` (`file` <= `8 MiB`, optional `previewDataUrl`, `width`, `height`). |
| `DELETE` | `/api/v1/events/:eventId/certificate-template/background` | Clears background bytes and resets template status to `DRAFT`. |
| `PUT` | `/api/v1/events/:eventId/certificate-template` | Saves normalized field positioning/styling (`attendeeName`, `certificateId`) and optional `backgroundPreviewUrl`. |
| `POST` | `/api/v1/events/:eventId/certificate-template/activate` | Optionally saves body config, validates background + enabled `attendeeName` field, and sets status to `ACTIVE`. |
| `POST` | `/api/v1/events/:eventId/certificate-template/deactivate` | Reverts template status to `DRAFT`. |
| `GET` | `/api/v1/events/:eventId/certificate-template/preview-pdf` | Generates and streams a sample PDF (`Juan Dela Cruz`, `CERT-YYYY-00001`) with `Cache-Control: no-store`. |

### 11.2 Attendee Certificates & Public Verification

#### 11.2.1 Get My Certificate Status for Event (with Auto-Issuance)
- **URL:** `GET /api/v1/events/:eventIdOrSlug/my-certificate`
- **Access Control:** Authenticated (`JwtAuthGuard`)
- **Success Response (`200 OK`):** Returns `AttendeeCertificateStatusDto` where `state` is `NOT_REGISTERED`, `IN_PROGRESS`, `NO_REQUIRED_BOOTHS`, `TEMPLATE_UNAVAILABLE`, `READY`, or `GENERATION_FAILED`.

```json
{
  "success": true,
  "data": {
    "state": "READY",
    "eventId": "e2a1496a-04b3-4f98-904d-17bb27a7c501",
    "eventName": "BSIT Tech Summit 2026",
    "templateActive": true,
    "certification": {
      "requiredVisitedCount": 2,
      "requiredTotalCount": 2,
      "requiredPercent": 100,
      "hasRequiredBooths": true,
      "eligible": true
    },
    "certificate": {
      "id": "c7a89f01-1234-4abc-9def-001122334455",
      "certificateCode": "CERT-2026-A7K9M2",
      "eventId": "e2a1496a-04b3-4f98-904d-17bb27a7c501",
      "eventName": "BSIT Tech Summit 2026",
      "eventDateText": "November 15, 2026",
      "attendeeName": "Alen Mikel Umandal",
      "issuedAt": "2026-11-15T15:30:00.000Z",
      "verificationUrl": "https://checkpoint.dlsud-ilt.workers.dev/certificates/verify/CERT-2026-A7K9M2"
    },
    "message": "Your certificate is ready."
  }
}
```

#### 11.2.2 Retry Certificate Generation
- **URL:** `POST /api/v1/events/:eventIdOrSlug/my-certificate/retry`
- **Access Control:** Authenticated (`JwtAuthGuard`)

#### 11.2.3 List My Unlocked Certificates
- **URL:** `GET /api/v1/certificates/mine`
- **Access Control:** Authenticated (`JwtAuthGuard`)
- **Success Response (`200 OK`):** Array of `IssuedCertificateSummaryDto` (excludes locked certificates).

#### 11.2.4 Download Certificate PDF
- **URL:** `GET /api/v1/certificates/:certificateId/pdf`
- **Access Control:** Authenticated (`JwtAuthGuard`, owner, event organizer/co-organizer, or `ADMIN`)
- **Query Parameters:** `download` (`true` sets `Content-Disposition: attachment`; otherwise `inline`)
- **Response Headers:** `Content-Type: application/pdf`, `Cache-Control: no-store`
- **Errors:** `403` (not owner or locked due to newly added required booth), `404`.

#### 11.2.5 Verify Certificate Authenticity (Public)
- **URL:** `GET /api/v1/certificates/verify/:certificateCode`
- **Access Control:** Public
- **Success Response (`200 OK`):**

```json
{
  "success": true,
  "data": {
    "valid": true,
    "certificateCode": "CERT-2026-A7K9M2",
    "attendeeName": "Alen Mikel Umandal",
    "eventName": "BSIT Tech Summit 2026",
    "eventDateText": "November 15, 2026",
    "issuedAt": "2026-11-15T15:30:00.000Z"
  }
}
```

- **Errors:** `404` (certificate code not found or currently locked).

---

## 12. Mail Diagnostics & Dispatch (`/mail`)

Provides mail provider connectivity verification and direct mail testing (`AppsScriptMailProvider` over HTTPS Port 443, `SmtpMailProvider`, or `MockMailProvider` depending on `MAIL_DRIVER` and configured credentials).

### 12.1 Verify Mail Provider Connection
- **URL:** `GET /api/v1/mail/verify`
- **Access Control:** Public
- **Success Response (`200 OK`):** `{ "connected": true, "message": "Mail provider connection verified successfully." }`

### 12.2 Send Test Email
- **URL:** `POST /api/v1/mail/test`
- **Access Control:** Public
- **Request Body:** `{ "to": "recipient@example.com" }`
- **Success Response (`201 Created`):** `{ "message": "Test email dispatched to recipient@example.com", "messageId": "<msg-id>" }`
- **Errors:** `400` (invalid `to`), `500` (delivery failure).

### 12.3 Send Custom Email
- **URL:** `POST /api/v1/mail/send`
- **Access Control:** Public
- **Request Body:** `{ "to": "recipient@example.com", "subject": "Hello", "text": "Plain text", "html": "<p>HTML</p>" }` (`to` may be `string | string[]`)
- **Success Response (`201 Created`):** `{ "message": "Email dispatched successfully", "messageId": "<msg-id>" }`
- **Errors:** `400` (missing `to` or `subject`), `500` (delivery failure).
