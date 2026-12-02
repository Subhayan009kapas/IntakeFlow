# IntakeFlow

Client document collection portal for small firms — stop chasing clients for documents over WhatsApp and email.

IntakeFlow lets a firm create reusable checklists (templates), send them as requests to clients, collect file uploads and text answers, review/approve/reject submissions, and keep an audit trail. Built from scratch as a portfolio full-stack project and deployed on AWS.

> Note: this app lives in a monorepo (`frontend/` + `backend/`). This README covers the whole project.

---
## Live demo

- App: [http://32.237.98.220](http://32.237.98.220)
- API: [http://32.237.98.220:8000/docs](http://32.237.98.220:8000/docs)

> EC2 free-tier demo. Instance must be running; IP can change if the instance is stopped/started.

## Problem

Freelancers, bookkeepers, CAs, and small agencies repeatedly ask clients for documents. Files arrive incomplete, renamed badly, or in the wrong place. There is no shared checklist or approve/reject loop.

## Solution

- Staff create **templates** (checklists)
- Staff send a **request** to one client
- Client uploads files / submits answers
- Staff **approve** or **reject** with comments
- Emails for invites, request send, reminders, and “client submitted” notifications

---

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, React Router |
| Backend | FastAPI, SQLAlchemy 2, Alembic, JWT |
| Database | PostgreSQL (Docker locally, AWS RDS in production) |
| Files | Local disk → AWS S3 |
| Email | SMTP (Mailpit locally, Gmail App Password on EC2) |
| Deploy | Docker + Docker Compose on AWS EC2 |
| Cloud | AWS RDS, S3, EC2 (Sydney `ap-southeast-2`) |

---

## How it was built (scratch → AWS)

### Phase 1 — Backend foundation
Started with FastAPI, PostgreSQL, and Alembic. Modeled organizations and users first so every later feature could be multi-tenant (firm-scoped).

### Phase 2 — Auth and roles
Added owner registration, login, JWT, and roles:
- **Owner** — firm admin
- **Staff** — day-to-day work
- **Client** — only their own requests

Invite flow: staff invite → email link → client/staff sets password.

### Phase 3 — Core product loop (API first)
Built the business flow in the API before polishing UI:
1. Clients
2. Templates + checklist items (file / text)
3. Requests copied from templates
4. Client text submit + file upload
5. Staff review (approve / reject)

### Phase 4 — React UI
Built staff screens (dashboard, clients, templates, requests, team, activity, settings) and client screens (my requests, upload, settings). Used a shared API client with JWT storage.

### Phase 5 — Product polish
- Due dates + overdue reminders
- Audit / activity log
- Edit client, template, request (title/due date)
- Owner register UI
- Team deactivate / remove invite
- Notify staff when a client submits
- Mobile-friendly shell (hamburger drawer)
- Short GET response cache to make route switches feel faster when the DB is remote

### Phase 6 — Docker
Added Dockerfiles for API and web (nginx), plus Compose so the same images can run on a server.

### Phase 7 — AWS deployment
Moved from laptop-only to cloud:

1. **RDS** — managed Postgres  
2. **S3** — file storage for uploads  
3. **EC2** — runs API + frontend containers  
4. Configured `FRONTEND_URL`, `CORS_ORIGINS`, SMTP, and S3 on the server  
5. Opened security group ports (SSH, HTTP 80, API 8000)

Local and production use **different** `.env` values (Mailpit/localhost vs Gmail/public IP). Deploy scripts avoid overwriting the server `.env` with the Mac one.

---

## Architecture

```text
Browser
  └─ React (nginx on :80)
       └─ FastAPI (:8000)
            ├─ PostgreSQL (RDS)
            ├─ S3 (files)
            └─ SMTP (invites / reminders / notify)
