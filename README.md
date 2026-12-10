# ReclaimAI — AI-Powered Smart Lost & Found Platform

An end-to-end, multi-agent Lost & Found management ecosystem for campuses, universities, and public venues.

## Architecture & Google Services
- **Google Gemini AI (`@google/genai`):**
  - `gemini-3.8-flash` (`client.interactions.create`) for multimodal image analysis, structured attribute extraction, non-revealing ownership verification question generation, and answer evaluation.
  - `gemini-embedding-2` (`client.models.embedContent`) for semantic text embeddings.
  - Clearly labelled **Mock Heuristic AI Mode** fallback when `GEMINI_API_KEY` is unset.
- **6-Agent Workflow (`server/src/ai/engine.ts`):**
  1. `Image Analysis Agent`
  2. `Description Analysis Agent`
  3. `Matching Agent` (5-axis weighted scoring: Image, Description, Category/Visual, Geo-Distance, Time Proximity)
  4. `Ownership Verification Agent` (non-revealing Q&A + Admin escalation for uncertain claims)
  5. `Notification Agent`
  6. `Recovery Coordination Agent`
- **Database & Storage:** Supabase PostgreSQL + `pgvector` (`supabase/schema.sql`) + Supabase Storage (`item-images` bucket), with local SQLite fallback.
- **Frontend:** React, TypeScript, Tailwind CSS, Framer Motion, Recharts, and Leaflet/OpenStreetMap across 9 dedicated pages with WCAG 2.1 AA accessibility.

## Security
- JWT authentication + `bcryptjs` password hashing + Role-Based Access Control (`user`, `admin`).
- Rate-limited auth endpoints, security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`), and validated `multer` image uploads.
- Private identifying details are redacted during public browsing and never leaked in verification questions.

## Commands
```bash
npm run dev     # Start backend (4000) & frontend (5173)
npm test        # Run backend (node:test) & frontend (Vitest) test suites
npm run build   # Type-check & build server + client
```
