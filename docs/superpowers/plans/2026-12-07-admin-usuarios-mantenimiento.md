# Admin panel (users) + Request Maintenance inbox - Implementation Plan

> For agentic workers: implement task by task (native, single session).

**Goal:** `/admin` for role `admin` (users CRUD-lite) and a realtor-facing `/maintenance` form feeding an admin inbox.

**Architecture:** early routes in `fetch()` before the Sheet fetch (D1 only, no Sheet access, no CPU spike). Helpers `adminRoutes`, page renderers, `ADMIN_CSS`. Spec: approved in chat 2026-12-07 (temp passwords shown once, no email, admin cannot deactivate self, same-origin check on POST).

**Tech Stack:** Cloudflare Worker, D1 (SQLite stand-in `node:sqlite` in tests).

## Global Constraints
- Admin password min 12, users 8 (`minPassLen`). Portal sends no emails. Claude never sees real passwords.
- All output escaped with `esc()`; POST requires same origin; admin pages `Cache-Control: no-store`.

## Review Focus
- Realtor hits `/admin` -> 403/redirect, never data.
- Admin deactivates/resets self -> refused.
- Duplicate username (case-insensitive) -> friendly error, no row.
- XSS in username/alias/maintenance message is escaped.
- Reset kills old sessions (session_version+1) and forces must_change.

### Task 1: Admin routes + users (tests first in /home/claude/work/test.mjs)
- list/search, create (temp pw once), edit (office, agent_match, aliases, portal_activo), toggle active, reset.
### Task 2: Maintenance
- `/maintenance` GET/POST (max 10 per hour per user), `/admin/maintenance` inbox + resolve/reopen.
### Task 3: Nav wiring
- topbar Admin link for admins; "Request Maintenance" button in nav row; ADMIN_CSS.
