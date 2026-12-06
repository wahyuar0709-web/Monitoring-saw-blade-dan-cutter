# PROJECT_BASELINE.md

**Application:** BladeTrack — Monitoring Saw Blade & Cutter  
**Audit Date:** 2026-12-05  
**Phase:** Phase 0 — Safety & Project Preservation  
**Workspace Root:** `/app/applet`

---

## 1. Git & Working Tree Status

- **VCS Metadata Status:** No `.git` directory exists in the workspace root (`git status` returned `fatal: not a git repository`).
- **Limitation:** Because `.git` history is absent from the imported/provisioned workspace container, the following Phase 0 items **cannot be verified from local workspace state** and require checking the upstream source repository if needed:
  - Current Git branch name
  - Latest commits / commit history
  - Uncommitted, staged, modified, or untracked file diffs relative to `HEAD`
- **Preservation Actions Enforced:**
  - Zero edits were made to application source files (`src/`), `firestore.rules`, `firebase-blueprint.json`, `firebase-applet-config.json`, `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.github/workflows/deploy-pages.yml`, or `public/`.
  - Production Firebase database (`ai-studio-2eb9ada9-63af-4d4c-9720-aeb876db26d0`) and security rules were not modified or redeployed.
- **Residual Non-Production / Reference Artifacts Observed in Workspace:**
  - `public/assets/aistudio/` contains `MASTER_PLAN_PWA_SAW_BLADE_CUTTER_ec4e6116.md` and 6 design reference PNG screenshots (unreferenced by runtime code in `src/`).
  - `public/data/` contains bundled clean seed/migration files (`master-seed.json`, `full-migration-clean.json`, `BladeTrack_Migrasi_Clean_2026-12-05.xlsx`).
  - `vite.config.ts` contains a dead build plugin (`copy-unbundled-src-assets`) referencing non-existent `src/assets`.
  - No server entrypoint (`server.ts`) or `firestore.indexes.json` file exists in the repository.

---

## 2. Repository Structure & Source Inventory

### 2.1 Root Configuration & Deployment Files

| Path | Role | Notes |
| --- | --- | --- |
| `package.json` | Dependencies & npm scripts | `dev`, `build`, `preview`, `clean`, `lint` (`tsc --noEmit`) |
| `bun.lock` | Lockfile | Dependency resolution lockfile (Bun) |
| `tsconfig.json` | TypeScript config | `ES2022`, `react-jsx`, `noEmit: true`; `strict` not enabled |
| `vite.config.ts` | Vite 8 + Tailwind v4 + Workbox PWA | Base path via `VITE_BASE_PATH`, 10 MB precache limit |
| `index.html` | SPA shell & fonts/meta | Indonesian (`lang="id"`), Google Fonts + root-absolute icon links |
| `firebase-applet-config.json` | Firebase client SDK config | Project `gen-lang-client-0337625546`, DB `ai-studio-2eb9ada9-63af-4d4c-9720-aeb876db26d0` |
| `firebase-blueprint.json` | Firestore schema blueprint | 14 collections documented |
| `firestore.rules` | Firestore Security Rules | 553 lines, default deny, email-verified RBAC |
| `.github/workflows/deploy-pages.yml` | GitHub Pages CI/CD | Node 22 + Bun build with `VITE_BASE_PATH=/<repo>/` |
| `.env.example` | Environment template | Documents optional `VITE_BASE_PATH` and `DISABLE_HMR` |
| `metadata.json` | App metadata | App title & description |

### 2.2 Public Assets & Bundled Data

- `public/icon.svg`, `public/apple-touch-icon.png`, `public/pwa-192x192.png`, `public/pwa-512x512.png`, `public/pwa-maskable-512x512.png`
- `public/data/master-seed.json` (313 KB: 72 `toolTypes`, 610 `toolUnits`, 18 `machines`, 73 `toolMachines`, 4 `vendors`)
- `public/data/full-migration-clean.json` (1.6 MB: 72 `toolTypes`, 610 `toolUnits`, 19 `machines`, 87 `toolMachines`, 4 `vendors`, 251 `regrindOrders`, 1,761 `movementLogs`, 400 `auditChanges`)
- `public/data/BladeTrack_Migrasi_Clean_2026-12-05.xlsx` (675 KB downloadable clean workbook)
- `public/assets/aistudio/` (Design/master-plan markdown + 6 PNG screenshots — copied into `dist/` during Vite build)

### 2.3 Application Source Inventory (`src/` — 28 files, 15,385 lines total)

| Module Category | File | Lines | Responsibility |
| --- | --- | --- | --- |
| Entry & Shell | `src/main.tsx` | 22 | React root mount + `ErrorBoundary` |
| Entry & Shell | `src/App.tsx` | 743 | Navigation rail, role gating, hash routing, toast container, page switcher |
| Entry & Shell | `src/index.css` | 215 | Tailwind CSS v4 tokens, dark/light surfaces, print media CSS |
| State & Domain | `src/context/AppContext.tsx` | 395 | Auth listener, user profile sync, centralized Firestore data cache, theme, toast |
| State & Domain | `src/types/domain.ts` | 554 | Domain interfaces, RBAC helpers, `ACTIVITY_RULES` state machine, stock & aging calculators |
| Services & Libs | `src/services/firestoreService.ts` | 1858 | Firestore CRUD, `runTransaction` state engine, batch migration/reset, XLSX/JSON import |
| Services & Libs | `src/lib/firebase.ts` | 80 | Firebase app/auth/Firestore initialization, bootstrap admin constant |
| Services & Libs | `src/lib/offlineQueue.ts` | 90 | IndexedDB store (`bladetrack_offline_v1`) for offline movement drafts |
| Services & Libs | `src/lib/security.ts` | 64 | XLSX formula-injection sanitizer & safe `http(s)` URL sanitizer |
| Hooks | `src/hooks/usePWA.ts` | 77 | `beforeinstallprompt` / iOS standalone / `navigator.onLine` hooks |
| Hooks | `src/hooks/useEscapeKey.ts` | 17 | Modal Escape-key listener |
| Components | `src/components/ErrorBoundary.tsx` | 56 | Top-level error fallback (unwraps `FirestoreErrorInfo` JSON) |
| Components | `src/components/LoginScreen.tsx` | 145 | Google Sign-In + unverified/pending/disabled account gate |
| Components | `src/components/ExecutiveUI.tsx` | 155 | `GradientKpiCard`, `InlineSparkline`, `RankMedal` |
| Components | `src/components/PWAControls.tsx` | 101 | PWA install button (Chrome/Android + iOS guide) & offline banner |
| Components | `src/components/PurchaseRequisitionModal.tsx` | 802 | Printable Purchase Requisition (PR) & Excel export for Regrind Orders |
| Components | `src/components/QrLabelModal.tsx` | 142 | QR sticker generator & print view per unit |
| Components | `src/components/StockOpnamePanel.tsx` | 409 | Physical count / opname session & XLSX variance export |
| Pages | `src/pages/DashboardPage.tsx` | 1576 | Executive control tower KPIs, Recharts pies/bars, SLA/aging/SKU priority tables |
| Pages | `src/pages/ScanPage.tsx` | 1264 | Camera QR scanner (`@zxing/browser`), manual lookup, transactional movement & offline queue |
| Pages | `src/pages/ToolUnitsPage.tsx` | 1057 | Unit registry, batch unit registration, unit history modal, QR/XLSX export |
| Pages | `src/pages/RegrindOrdersPage.tsx` | 1526 | Regrind order drafts, Bea Cukai/SJ tracking, batch send, partial receive, discrepancy, PR modal |
| Pages | `src/pages/QueuesPage.tsx` | 357 | Offline draft queue sync & SPV approval queue (`PENDING_APPROVAL` review) |
| Pages | `src/pages/RegrindRequestsPage.tsx` | 541 | Production operator requests (`BELUM_DICATAT` -> `SUDAH_DICATAT` / `DIBATALKAN`) |
| Pages | `src/pages/ProblemActionPage.tsx` | 557 | Quarantine/discrepancy/defect ticket tracking (`OPEN` -> `IN_PROGRESS` -> `CLOSED`) |
| Pages | `src/pages/StockStatusPage.tsx` | 219 | Per-SKU stock readiness (`KRITIS` / `TIPIS` / `AMAN`) & XLSX export |
| Pages | `src/pages/MovementLogPage.tsx` | 315 | Movement ledger viewer, date/activity filters, 300/all fetch toggle, XLSX export |
| Pages | `src/pages/MonitoringPage.tsx` | 267 | Machines, Vendors SLA, and Aging unit monitor |
| Pages | `src/pages/MasterDataPage.tsx` | 784 | Tool types (`toolTypes`), machines (`machines`), tool-machine mappings, vendors (`vendors`) |
| Pages | `src/pages/AdminPage.tsx` | 1255 | User role management, system settings, clean/migration JSON/XLSX import, backup/reset, audit logs |

---

## 3. Environment Configuration & Infrastructure

- **Runtime Model:** Pure client-side React SPA hosted statically (GitHub Pages workflow configured via `.github/workflows/deploy-pages.yml`). No Express/Node API server is executed at runtime (`server.ts` does not exist).
- **Environment Variables:**
  - `.env.example` defines only non-secret build/dev flags: `VITE_BASE_PATH` and `DISABLE_HMR`.
  - No `.env`, `.env.local`, or server secret files were found in the workspace.
- **Firebase Configuration (`firebase-applet-config.json`):**
  - Public Firebase Web App configuration (`apiKey`, `authDomain`, `projectId`, `firestoreDatabaseId`) is committed in JSON and imported directly into `src/lib/firebase.ts`. (In Firebase Web apps, `apiKey` is a public project identifier rather than a secret; access control relies on Firebase Auth + `firestore.rules`.)
  - Named Firestore Database ID: `ai-studio-2eb9ada9-63af-4d4c-9720-aeb876db26d0`.
  - Offline persistence enabled via `persistentLocalCache({ tabManager: persistentMultipleTabManager() })` (`src/lib/firebase.ts`).
- **Firestore Collections (`firebase-blueprint.json`):**
  - `users`, `systemSettings`, `toolTypes`, `toolUnits`, `machines`, `toolMachines`, `vendors`, `regrindRequests`, `regrindOrders`, `movementLogs`, `problemActions`, `approvalRequests`, `auditLogs`, `meta` (import progress checkpoint `meta/importCheckpoint`).

---

## 4. Dependencies & Toolchain Baseline

- **Core Runtime:** React `^19.0.1`, React DOM `^19.0.1`, TypeScript `^7.0.2`, Vite `^8.3.0`, Tailwind CSS `^4.3.3`, `vite-plugin-pwa` `^2.0.0`.
- **UI & Utilities:** `firebase` `^13.4.0`, `recharts` `^3.11.3`, `lucide-react` `^0.546.0`, `@zxing/browser` `^0.2.1`, `@zxing/library` `^0.23.0`, `qrcode` `^1.5.4`, `xlsx` `^0.18.5`.
- **Unused Dependencies Present in `package.json` (0 imports in `src/`):**
  - `@google/genai`, `express`, `dotenv`, `motion`, `@types/express`, `tsx`.
- **Known Dependency Vulnerabilities (`bun audit`):** **8 vulnerabilities total (3 High, 4 Moderate, 1 Low)**
  - **High (2x):** `xlsx@0.18.5` (direct dependency) — Prototype Pollution (`<0.19.3`) and Regular Expression Denial of Service (`<0.20.2`).
  - **High (1x) + Low (1x):** `@grpc/grpc-js@1.9.16` (transitive via `firebase`) — `getAuthContext` issue (`<1.13.6`) and error message leak (`<1.13.6`).
  - **Moderate (4x):** `glob@11.1.0` (1x) and `minimatch@10.2.6 / 5.1.9` (3x) via `vite-plugin-pwa > workbox-build`.

---

## 5. Current Application Architecture Summary

1. **Authentication & RBAC (`LoginScreen.tsx`, `AppContext.tsx`, `firestore.rules`):**
   - Google OAuth popup (`signInWithPopup`) with `email_verified == true` requirement.
   - New users default to `role: 'PENDING'`, `active: false` unless email matches `BOOTSTRAP_ADMIN_EMAIL` (`elsafitriani757@gmail.com`), which auto-promotes to `ADMIN`.
   - Supported roles: `PENDING`, `OPERATOR`, `PRODUCTION_LEADER`, `PURCHASING`, `EXIM`, `SPV`, `AUDITOR`, `ADMIN`.
2. **State Management & Data Loading (`AppContext.tsx`):**
   - Single centralized React Context fetches 10 collections on login and whenever `refreshAll()` is invoked after mutations.
   - Hash-based routing (`window.location.hash = '#/...'`) handles deep links (`#/scan/<unitId>`, `#/orders`, etc.) without a router library.
3. **Core Lifecycle Engine (`firestoreService.ts` + `domain.ts`):**
   - `ACTIVITY_RULES` defines valid transitions across 7 unit statuses: `(BELUM ADA)`, `SIAP PAKAI`, `DIPAKAI`, `MENUNGGU ASAH`, `DIASAH`, `PERLU CEK`, `SCRAP`.
   - `executeMovementTransaction` uses Firestore `runTransaction` to atomically update `toolUnits`, append an immutable `movementLogs` document, and synchronize `regrindOrders` / `regrindRequests` / `problemActions`.
   - Optional SPV approval gate (`requireSpvApproval`) routes `SCRAP / RUSAK`, `LOLOS CEK KARAT`, and `DIALIHKAN KE ASAH` into `approvalRequests` when executed by non-SPV/non-Admin users.
4. **Offline Support:**
   - Firestore client persistent IndexedDB cache (`src/lib/firebase.ts`) + custom IndexedDB queue (`src/lib/offlineQueue.ts`) for offline movement drafts synced manually from `QueuesPage`.
5. **Existing Verification Baseline (Read-Only Checks):**
   - `tsc --noEmit` (with project config AND `--strict --noUnusedLocals --noUnusedParameters`): **Passes (0 errors)**.
   - Automated test suites (Unit / Integration / Rules / E2E): **None present (0 test files)**.
