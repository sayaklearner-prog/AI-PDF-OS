# 📄 PDF OS — AI Document Platform & Universal PDF-to-QR Studio

<p align="center">
  <strong>Transform the way you create, edit, analyze, manage, and share documents.</strong>
  <br />
  An AI-powered document workspace combining PDF editing, contract intelligence, document automation, and dynamic QR publishing.
</p>

<p align="center">
  <a href="https://github.com/sayaklearner-prog/AI-PDF-OS/actions/workflows/ci-cd.yml">
    <img src="https://github.com/sayaklearner-prog/AI-PDF-OS/actions/workflows/ci-cd.yml/badge.svg" alt="CI/CD Pipeline" />
  </a>
  <img src="https://img.shields.io/badge/Next.js-16.2-000000?logo=next.js" alt="Next.js" />
  <img src="https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs&logoColor=white" alt="NestJS" />
  <img src="https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma" alt="Prisma" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
</p>

---

## 📌 Overview

**PDF OS** is a full-stack AI document platform designed to bring document management, PDF manipulation, contract intelligence, and document distribution into a single workspace.

It combines a powerful PDF editor and toolkit with a multi-agent AI contract analysis system and a universal PDF-to-QR publishing studio.

Users can create and modify documents, extract meaningful insights from contracts, identify potential contractual risks, and publish PDFs through dynamic, universally scannable QR codes.

### Core Capabilities

- **PDF Workspace:** Edit, organize, annotate, sign, and export PDF documents.
- **AI Contract Intelligence:** Multi-agent analysis for contract extraction, risk assessment, negotiation, and summarization.
- **Universal PDF-to-QR Studio:** Generate dynamic QR codes with customizable branding, password protection, expiry controls, and analytics.
- **Document Toolkit:** Merge, split, compress, watermark, and organize PDF files.
- **Secure Authentication:** Password hashing, token revocation, email OTP verification, and user-level data isolation.
- **Cloud Storage:** Persistent document storage with multiple fallback layers.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript |
| Styling | Tailwind CSS v4 |
| State Management | Zustand |
| Backend | NestJS 11, Node.js |
| Database | PostgreSQL, SQLite |
| ORM | Prisma 6 |
| Real-time Communication | Socket.IO |
| PDF Processing | pdf-lib, pdfjs-dist, pdf-parse |
| QR Generation | qrcode, QRCodeSVG |
| OCR | Tesseract.js |
| AI Integration | AI/ML API, Featherless API |
| Cloud Database & Storage | Supabase |
| Frontend Deployment | Vercel |
| Backend Deployment | Render |
| Email Delivery | Brevo, Resend |
| CI/CD | GitHub Actions |

---

# ✨ Features

## 1. 📱 PDF-to-QR Publishing Studio

A dynamic document publishing system that transforms PDFs into universally accessible QR codes.

### Dynamic QR Publishing
- Convert uploaded or workspace PDFs into dynamic, short-URL QR codes.
- Public document access through `/q/:token`.
- Permanent three-tier document storage:
  1. Supabase Storage.
  2. PostgreSQL byte storage (up to 15 MB).
  3. Local disk cache with automatic recovery.

### QR Customization
- Live QR preview using `QRCodeSVG`.
- Custom foreground and background colors.
- Built-in brand color presets.
- Real-time WCAG contrast validation (minimum 4.5:1).
- QR error correction levels: L, M, Q, and H.

### Security & Access Management
- Optional password-protected QR codes.
- Secure password hashing using `scrypt`.
- HMAC-based access tokens.
- Configurable expiration dates.
- Pause and resume publishing.
- Document and QR deletion controls.

### Export & Diagnostics
- PNG export (1024px).
- SVG vector export.
- Printable QR sheet generation.
- Embed or stamp QR codes directly onto PDF pages.
- Six-point universal QR scan-readiness validation.
- RFC 7233 `206 Partial Content` byte-range streaming.
- ISO 18004-compliant four-module QR quiet zone.

### Analytics Dashboard
- Total scan counts.
- Daily scan trends.
- Device and browser breakdown.
- Recent scan activity.
- Searchable and filterable QR campaign directory.

---

## 2. 📝 Light-Studio PDF Editor

A browser-based PDF editing environment built using `pdfjs-dist` and `pdf-lib`, without requiring expiring commercial PDF viewer licenses.

### Document Navigation
- Continuous vertical scrolling across PDF pages.
- Synchronized page navigation.
- Collapsible page-organizer sidebar.
- Rotate, reorder, duplicate, delete, and insert blank pages.

### Editing & Annotation Tools

| Tool | Functionality |
|---|---|
| Text | Add and edit text |
| Highlight | Highlight important content |
| Whiteout | Cover existing document content |
| Freehand Draw | Draw directly on PDF pages |
| Shapes | Rectangle and ellipse |
| Lines | Line and arrow annotations |
| Image | Insert images into documents |
| Stamps | APPROVED, CONFIDENTIAL, PAID, DRAFT, FINAL, VOID |
| E-Signature | Draw, type, or upload signatures |
| QR Stamp | Insert QR codes into PDF pages |
| Watermark | Add customizable document watermarks |

### Save & Export
- Save edited documents directly to the cloud workspace.
- Preserve existing document IDs.
- Automatically serve updated PDFs through their existing QR codes.
- Export flattened PDF documents for downloading.

---

## 3. ⚙️ PDF Toolkit Suite

A collection of document-processing utilities designed to handle everyday PDF operations without requiring separate applications.

| Tool | Description |
|---|---|
| Merge | Combine multiple PDF files into one document |
| Split | Extract pages using custom page ranges |
| Compress | Reduce PDF size using selectable quality presets |
| Watermark | Add customizable text watermarks |
| Images to PDF | Convert images into PDF documents |
| Organize | Visually reorder and rotate individual pages |

### Compression Presets
- Low
- Medium
- High
- Extreme

### Watermark Customization
- Custom text and color.
- Opacity and font size.
- Rotation and positioning.
- Center, top, bottom, and tiled placement.

---

## 4. 🤖 AI Contract Intelligence & Copilot

PDF OS integrates multi-agent AI workflows to transform static contracts into structured, searchable, and actionable information.

### Multi-Agent Architecture

The AI contract intelligence pipeline consists of four specialized agents:

| Agent | Responsibility |
|---|---|
| Extractor Agent | Extracts relevant contract information and clauses |
| Risk Agent | Identifies potential contractual risks |
| Negotiation Agent | Generates alternative clause recommendations |
| Summary Agent | Produces structured contract summaries |

### AI Capabilities
- Executive contract summaries.
- Clause extraction and exploration.
- Contract risk analysis.
- Clause rewriting with accept/reject workflows.
- Side-by-side contract comparison.
- Citation-aware AI chat.
- Document retrieval through vector-based search.
- OCR-assisted document processing.

### AI Provider Architecture

Dual-provider integration with automatic fallback support.

**Primary Provider**
- AI/ML API
- Default model: `gpt-4o`

**Fallback Provider**
- Featherless API
- Default model: `meta-llama/Meta-Llama-3.1-8B-Instruct`

This architecture provides flexibility when integrating different language models and helps maintain AI functionality when the primary provider is unavailable.

---

## 5. 🔐 Authentication & Account Security

PDF OS implements a dedicated authentication system with password protection, token lifecycle management, and secure account recovery.

### Authentication
- Email and password registration.
- Restricted to `@gmail.com` accounts.
- Login and logout.
- Authenticated user profiles.
- Password change functionality.

### Password Security
- Salted password hashing using `crypto.scrypt`.
- Constant-time password verification using `crypto.timingSafeEqual`.
- HMAC-SHA256 Bearer token authentication.
- Token revocation through `tokenVersion`.

### Password Recovery
- Six-digit email OTP verification.
- Single-use OTP codes.
- HMAC-hashed OTP storage.
- 15-minute OTP expiration.
- Request cooldown.
- Attempt lockout protection.

### Email Delivery

Supports HTTPS-based email delivery through:

- Brevo.
- Resend.

HTTPS API integration ensures compatibility with hosting environments where traditional SMTP ports may be restricted.

### Data Isolation
- Per-user document isolation.
- Per-user QR campaign isolation.
- Protected AI data.
- Backend `AuthGuard` enforcement.

---

# 🏗️ System Architecture

PDF OS follows a modular full-stack architecture separating the frontend, backend API, database, storage infrastructure, and external AI services.

```mermaid
flowchart TD
    USER["Browser / Phone Camera"]

    subgraph FRONTEND["Frontend Layer"]
        FE["Next.js 16 + React 19"]
        UI["PDF Editor / Dashboard / QR Studio"]
    end

    subgraph BACKEND["Backend Layer"]
        API["NestJS 11 API"]
        AUTH["Authentication Module"]
        DOC["Document Processing"]
        QR["QR Publishing"]
        AI["AI Contract Intelligence"]
        COL["Real-time Collaboration"]
    end

    subgraph DATA["Data & Storage"]
        DB[("PostgreSQL / SQLite")]
        SUPA["Supabase Storage"]
    end

    subgraph SERVICES["External Services"]
        LLM["AI/ML API / Featherless"]
        MAIL["Brevo / Resend"]
    end

    USER --> FE
    FE --> UI
    UI --> API

    USER -->|"Scan QR"| QR

    API --> AUTH
    API --> DOC
    API --> QR
    API --> AI
    API --> COL

    AUTH --> DB
    DOC --> DB
    DOC --> SUPA
    QR --> DB
    QR --> SUPA
    AI --> LLM
    AUTH --> MAIL
```

### Infrastructure

| Component | Platform |
|---|---|
| Frontend Hosting | Vercel |
| Backend Hosting | Render |
| Database | Supabase PostgreSQL |
| Object Storage | Supabase Storage |
| Email Services | Brevo / Resend |
| Source Control | GitHub |
| CI/CD | GitHub Actions |

---

# 📂 Project Structure

```text
AI-PDF-OS/
│
├── .github/
│   └── workflows/
│       └── ci-cd.yml
│
├── docker-compose.yml
│
├── backend/
│   ├── Dockerfile
│   ├── start.sh
│   ├── .env.example
│   │
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── schema.postgresql.prisma
│   │
│   └── src/
│       ├── auth/
│       ├── documents/
│       ├── qr/
│       ├── storage/
│       ├── ai/
│       └── collaboration/
│
└── frontend/
    ├── .env.example
    │
    └── src/
        ├── app/
        ├── lib/
        ├── store/
        │
        └── components/
            ├── Auth/
            ├── Dashboard/
            ├── Editor/
            ├── QR/
            ├── Tools/
            ├── AI/
            └── UI/
```

### Backend Modules

- `auth/` — Authentication, authorization, account recovery, and email OTP.
- `documents/` — Document upload, CRUD, publishing, toolkit operations, and QR stamping.
- `qr/` — Dynamic QR management, public access, verification, and analytics.
- `storage/` — Three-tier document storage infrastructure.
- `ai/` — AI agents, LLM providers, OCR, risk analysis, and contract comparison.
- `collaboration/` — Real-time WebSocket communication.

### Frontend Modules

- `app/` — Landing page and authenticated workspace.
- `lib/` — API client, editor types, and PDF export utilities.
- `store/` — Zustand-based application state.
- `components/` — Authentication, dashboard, editor, QR, toolkit, AI, and shared UI components.

---

# 🚀 Getting Started

Follow these instructions to run PDF OS locally.

## Prerequisites

Make sure you have the following installed:

- Node.js 20+
- npm
- Git

## 1. Clone the Repository

```bash
git clone https://github.com/sayaklearner-prog/AI-PDF-OS.git

cd AI-PDF-OS
```

## 2. Configure the Backend

```bash
cd backend

cp .env.example .env

npm install

npx prisma generate

npx prisma db push

npm run start:dev
```

The backend API will be available at:

```text
http://localhost:3001
```

Health check:

```text
http://localhost:3001/health
```

**Default Database:** SQLite

```env
DATABASE_URL="file:./dev.db"
```

SQLite is used for local development, so an external database is not required.

## 3. Configure the Frontend

Open a second terminal:

```bash
cd frontend

cp .env.example .env.local

npm install

npm run dev
```

Open the application:

```text
http://localhost:3000
```

## 4. Optional: Docker Services

To start the optional local PostgreSQL, Redis, and MinIO services:

```bash
docker compose up -d
```

---

# 🔑 Environment Configuration

## Backend — `backend/.env`

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | SQLite or PostgreSQL connection string |
| `PORT` | No | Backend port (default: 3001) |
| `PUBLIC_API_URL` | Production | Public backend URL used in QR codes |
| `FRONTEND_URL` | Production | Allowed frontend CORS origins |
| `AUTH_SECRET` | Production | Secret for signing authentication tokens |
| `QR_ACCESS_SECRET` | No | Secret for password-protected QR access tokens |
| `SUPABASE_URL` | No | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | No | Server-side Supabase secret key |
| `SUPABASE_STORAGE_BUCKET` | No | Storage bucket (default: `pdf-os-files`) |
| `STORE_PDF_IN_DB` | No | Enables database PDF fallback (default: `true`) |
| `BREVO_API_KEY` | No | Brevo email API key |
| `RESEND_API_KEY` | No | Resend email API key |
| `EMAIL_FROM` | Conditional | Verified email sender address |
| `AIML_API_KEY` | No | AI/ML API key |
| `AIML_MODEL` | No | Primary AI model |
| `FEATHERLESS_API_KEY` | No | Featherless API key |
| `FEATHERLESS_MODEL` | No | Fallback AI model |

## Frontend — `frontend/.env.local`

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | Yes | Backend API base URL without a trailing slash |

Example:

```env
NEXT_PUBLIC_API_URL=http://localhost:3001
```

---

# 🔌 API Reference

The backend exposes REST API endpoints grouped by functionality.

## Health

| Method | Endpoint |
|---|---|
| GET | `/` |
| GET | `/health` |

## Authentication

| Method | Endpoint |
|---|---|
| POST | `/auth/register` |
| POST | `/auth/login` |
| POST | `/auth/logout` |
| GET | `/auth/me` |
| PATCH | `/auth/profile` |
| POST | `/auth/change-password` |
| POST | `/auth/forgot-password` |
| POST | `/auth/reset-password` |

## Documents & PDF Toolkit

| Method | Endpoint |
|---|---|
| GET | `/documents` |
| POST | `/documents/upload` |
| POST | `/documents/publish` |
| GET | `/documents/:id` |
| PATCH | `/documents/:id` |
| DELETE | `/documents/:id` |
| GET | `/documents/:id/view` |
| POST | `/documents/:id/stamp-qr` |
| POST | `/documents/merge` |
| POST | `/documents/split` |
| POST | `/documents/compress` |
| POST | `/documents/watermark` |
| POST | `/documents/images-to-pdf` |
| POST | `/documents/organize` |

## QR Codes

| Method | Endpoint |
|---|---|
| GET | `/qr` |
| POST | `/qr/create` |
| POST | `/qr/generate` |
| GET | `/qr/:token/verify` |
| GET | `/qr/:token/image` |
| PATCH | `/qr/:token` |
| DELETE | `/qr/:token` |
| GET | `/qr/stats/:token` |
| POST | `/qr/scan` |

## Public QR Access

| Method | Endpoint |
|---|---|
| GET | `/q/:token` |
| GET | `/qr/s/:token` |
| GET | `/qr/s/:token/pdf` |
| POST | `/qr/s/:token/unlock` |

## AI & Contract Intelligence

| Method | Endpoint |
|---|---|
| POST | `/ai/contracts/:id/analyze` |
| GET | `/ai/contracts/:id/status` |
| GET | `/ai/contracts/:id/summary` |
| GET | `/ai/contracts/:id/clauses` |
| POST | `/ai/contracts/:id/chat` |
| POST | `/ai/contracts/clauses/:clauseId/accept-rewrite` |
| POST | `/ai/contracts/clauses/:clauseId/reject-rewrite` |
| POST | `/ai/contracts/compare` |
| POST | `/ai/query` |
| POST | `/ai/ingest` |

---

# ☁️ Cloud Deployment

PDF OS uses a three-platform deployment architecture.

## 1. Supabase — Database & Storage

1. Create a Supabase project.
2. Create a storage bucket named `pdf-os-files`.
3. Obtain the PostgreSQL Session Pooler connection string.
4. Configure the Supabase project URL.
5. Configure the server-side Supabase secret key.

Ensure special characters in database passwords are URL-encoded.

## 2. Render — Backend Deployment

Create a new Render Web Service connected to the repository.

**Configuration:**

| Setting | Value |
|---|---|
| Root Directory | `backend` |
| Runtime | Docker |
| Dockerfile | `backend/Dockerfile` |
| Start Script | `backend/start.sh` |

Configure the production environment variables.

The startup script automatically selects the PostgreSQL Prisma schema when `DATABASE_URL` begins with `postgres://` or `postgresql://`.

After deployment, verify:

```text
https://your-service.onrender.com/health
```

Confirm that the database connection and QR storage readiness checks are successful.

## 3. Vercel — Frontend Deployment

1. Import the GitHub repository into Vercel.
2. Set the Root Directory to `frontend`.
3. Configure `NEXT_PUBLIC_API_URL` with the deployed Render backend URL.
4. Deploy the application.
5. Add the Vercel frontend URL to the backend's `FRONTEND_URL` configuration.

---

# 🔄 CI/CD Pipeline

PDF OS uses GitHub Actions to automate code validation and build verification.

Workflow:

```text
.github/workflows/ci-cd.yml
```

Triggered by pushes and pull requests to:

- `main`
- `master`

### Frontend Pipeline

- Install dependencies using `npm ci`.
- Run TypeScript validation.
- Build the Next.js application.
- Execute ESLint checks (non-blocking).

### Backend Pipeline

- Install dependencies using `npm ci`.
- Generate Prisma Client.
- Validate SQLite Prisma schema.
- Validate PostgreSQL Prisma schema.
- Build the NestJS application.
- Execute ESLint checks (non-blocking).

---

# 🛡️ Security Considerations

Security is an important part of the PDF OS architecture.

- Never commit `.env` files, API keys, passwords, or database dumps.
- Use strong production values for `AUTH_SECRET` and `QR_ACCESS_SECRET`.
- Passwords are stored as salted `scrypt` hashes, never as plaintext.
- Authentication tokens support revocation through `tokenVersion`.
- OTP codes are single-use, HMAC-hashed, and time-limited.
- Supabase service-role credentials must remain server-side.
- Never expose private storage credentials through frontend environment variables.
- Authenticated document, QR, and AI operations enforce per-user isolation.

---

# 👨‍💻 Author

**Built and maintained by Sayak Mondal**

PDF OS is an independent full-stack project exploring the intersection of:

- AI-powered document intelligence.
- Multi-agent LLM architectures.
- Contract analysis and automation.
- PDF processing and document engineering.
- Secure cloud infrastructure.
- Dynamic QR publishing and document distribution.

### Powered By

AI/ML API · Featherless · Supabase · Render · Vercel · Brevo

---

<p align="center">
  <strong>PDF OS</strong>
  <br />
  <em>One workspace. Every document. Smarter workflows.</em>
  <br /><br />
  <a href="https://github.com/sayaklearner-prog/AI-PDF-OS">
    View Repository
  </a>
</p>
