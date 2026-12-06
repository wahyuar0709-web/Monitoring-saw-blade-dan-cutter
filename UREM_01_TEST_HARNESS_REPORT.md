# UREM_01_TEST_HARNESS_REPORT.md

**Task:** `PHASE 4 — UREM-01 ONLY` (Test Harness & Firebase Security Rules Emulator)  
**Target Reference:** `wahyuar0709-web/Monitoring-saw-blade-dan-cutter` (`main` @ `2d423a4dea351313259f4563368f808676403768`)  
**Status:** **COMPLETED — STOPPED BEFORE `UREM-02` / `UREM-05` (Awaiting Approval)**

---

## 1. Baseline Commit & Repository Status

- **Target Repository / Branch / Commit:** `wahyuar0709-web/Monitoring-saw-blade-dan-cutter`, branch `main`, baseline commit `2d423a4dea351313259f4563368f808676403768`.
- **Container Workspace Note:** The `/app/applet` container does not contain a `.git` directory (`fatal: not a git repository`), so live `git status` / `git log` could not be queried locally from disk. All prior Phase 3 / Phase 3.5 baseline deliverables (`PROJECT_BASELINE.md`, `REMEDIATION_ROADMAP.md`, `INDEPENDENT_VALIDATION.md`, `SECURITY_VALIDATION.md`, `TRANSACTION_INTEGRITY_REVIEW.md`, `REMEDIATION_SAFETY_REVIEW.md`, `UPDATED_REMEDIATION_ROADMAP.md`) and application source files were preserved verbatim.
- **Pre-UREM-01 Test State:** Zero test runners, zero test files, and no `firebase.json` / emulator configuration existed prior to `UREM-01`.

---

## 2. Tools & Runtime Versions

| Component | Version / Binary |
| --- | --- |
| Node.js | `v22.23.5` |
| Bun | `1.4.5` |
| Firebase CLI (`firebase`) | `15.37.0` |
| Java Runtime (`openjdk-21-jre-headless`) | `OpenJDK 21.0.13.1` (required by `firebase-tools@15.37.0`) |
| Firestore Emulator JAR | `cloud-firestore-emulator-v1.22.0.jar` |
| Vitest (`vitest`) | `^5.1.2` |
| Rules Testing SDK (`@firebase/rules-unit-testing`) | `^6.0.0` |
| Firebase Client SDK (`firebase`) | `^13.4.0` |
| TypeScript (`typescript`) | `^7.0.2` |
| Vite (`vite`) | `^8.3.0` |

---

## 3. New Files Created

1. `/firebase.json` — Isolated Firestore Emulator configuration referencing `/firestore.rules`, bound to `127.0.0.1:8085`, `ui.enabled: false`, `singleProjectMode: true`.
2. `/vitest.config.ts` — Node test environment with `@` alias resolution, `20000ms` test/hook timeouts, and `fileParallelism: false` to avoid cross-file emulator state races.
3. `/.github/workflows/test.yml` — Dedicated CI test workflow with `unit-tests` (typecheck + `bun run test:unit`) and `rules-tests` (Java 21 + Firebase CLI + `bun run test:rules`).
4. `/tests/README.md` — Local prerequisites, port isolation notes, and test execution guide.
5. `/tests/unit/domain.test.ts` — Unit tests for `ACTIVITY_RULES`, `getValidActivitiesForStatus`, `STATUS_META`, `computeSafetyStock`, `classifyStockLevel`, 10-role RBAC helpers, aging/SLA logic, and ID utilities.
6. `/tests/unit/security.test.ts` — Unit tests for `sanitizeExcelCell`, `sanitizeExcelRows`, `sanitizeHttpUrl`, and `isSafeHttpUrl`.
7. `/tests/rules/helpers.ts` — Fail-fast emulator guard (`FIRESTORE_EMULATOR_HOST` + localhost + TCP reachability verification), 10-role identity fixtures, schema-valid document builders, and 14-collection baseline seeder.
8. `/tests/rules/rbacMatrix.test.ts` — Global auth/default-deny/email-verification/bootstrap tests plus exhaustive 10-role permission checks across all collections in `firestore.rules`.
9. `/tests/rules/baselineSecurityReproduction.test.ts` — Adversarial `Baseline Security Vulnerability Reproduction` suite reproducing `F-01-A` through `F-01-H` against the unmodified baseline rules.
10. `/UREM_01_TEST_HARNESS_REPORT.md` — This UREM-01 delivery report.

---

## 4. Modified Configuration Files

- `/package.json` — Added `test`, `test:unit`, and `test:rules` scripts (`lines 12-14`) and `devDependencies` (`@firebase/rules-unit-testing`, `vitest`).
- `/bun.lock` — Updated lockfile entries via `bun add -d vitest @firebase/rules-unit-testing`.
- *Untouched configurations:* `/tsconfig.json`, `/vite.config.ts`, `/.github/workflows/deploy-pages.yml`, `/firebase-applet-config.json`, `/firestore.rules`.

---

## 5. Added Dependencies

| Package | Version Range | Scope | Purpose |
| --- | --- | --- | --- |
| `vitest` | `^5.1.2` | `devDependencies` | Fast TypeScript unit & rules test runner |
| `@firebase/rules-unit-testing` | `^6.0.0` | `devDependencies` | Firestore Security Rules Emulator test harness & assertions |

*(System package `openjdk-21-jre-headless` `21.0.13.1` was also installed in the container so `firebase emulators:exec` runs locally.)*

---

## 6. Unit Test Results

Command: `bun run test:unit` (`vitest run tests/unit`)

- **Test Files:** `2 passed (2)`
- **Tests:** `33 passed (33)` (`tests/unit/domain.test.ts`: `26`, `tests/unit/security.test.ts`: `7`)
- **Duration:** `647ms`
- **Exit Code:** `0`

Covered behaviors:
- All 10 entries in `ACTIVITY_RULES` / `OFFICIAL_ACTIVITIES`, SPV eligibility flags, cycle-creation flags, `incrementsRegrind`, and machine/vendor/order preconditions.
- Valid and invalid status transitions for `(BELUM ADA)`, `SIAP PAKAI`, `DIPAKAI`, `MENUNGGU ASAH`, `DIASAH`, `PERLU CEK` (`KARAT` excluded), and `SCRAP` (`[]` terminal guard).
- `computeSafetyStock` and `classifyStockLevel` (`KRITIS`, inclusive `TIPIS` boundary, `AMAN`, negative/`0` clamps, and documented `NaN` baseline behavior).
- `canOperate`, `canEditMaster`, `canApprove`, `isAdminRole`, and `ROLE_LABELS` across all 10 roles + `undefined`.
- `getVendorSlaLimit`, `daysBetween`, `isUnitAgingOverdue`, `makeCycleId`, `sanitizeId`.
- `sanitizeExcelCell` & `sanitizeExcelRows` across all 6 formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`), mid-string `=`, Unicode, non-string preservation, and input immutability.
- `sanitizeHttpUrl` & `isSafeHttpUrl` for empty inputs, `http`/`https`, 400-char truncation, and blocked schemes (`javascript:`, `data:`, `file:`, `ftp:`, relative/malformed URLs).

---

## 7. Firestore Rules Emulator Test Results

Command: `bun run test:rules` (`firebase emulators:exec --only firestore --project demo-bladetrack "vitest run tests/rules"`)

- **Emulator Target:** Isolated `demo-bladetrack` on `127.0.0.1:8085` (never imports `firebase-applet-config.json`).
- **Test Files:** `2 passed (2)`
- **Tests:** `27 passed (27)` (`tests/rules/rbacMatrix.test.ts`: `19`, `tests/rules/baselineSecurityReproduction.test.ts`: `8`)
- **Duration:** `17.82s` (`rbacMatrix.test.ts`: `15320ms`, `baselineSecurityReproduction.test.ts`: `1441ms`)
- **Exit Code:** `0`
- **Fail-Fast Isolation Verification:** Running `npx vitest run tests/rules/baselineSecurityReproduction.test.ts` without `FIRESTORE_EMULATOR_HOST` exited `1` immediately with `[UREM-01] FIRESTORE_EMULATOR_HOST is not set. Refusing to run rules tests without a local Firestore Emulator.`, confirming zero fallback to live production Firestore.

---

## 8. Empirical 10-Role × Collection Access Matrix (Baseline `firestore.rules`)

All 10 roles (`ADMIN`, `WAREHOUSE_ADMIN`, `WAREHOUSE_SPV`, `WAREHOUSE_OPERATOR`, `PRODUCTION_LEADER`, `PRODUCTION_MANAGER`, `PURCHASING`, `EXIM`, `AUDITOR`, `PENDING`) plus unauthenticated, `email_verified: false`, inactive `ADMIN` (`active: false`), and bootstrap email (`elsafitriani757@gmail.com`) were executed against the Emulator.

| Collection | `PENDING` | `AUDITOR` / `PROD_MGR` | `PURCHASING` / `EXIM` | `PROD_LEADER` | `WH_OPERATOR` | `WH_ADMIN` | `WH_SPV` | `ADMIN` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `users` | Self `get`/name only | Self `get`/name only | Self `get`/name only | Self `get`/name only | Self `get`/name only | Self `get`/name only | Self `get`/name only | Full (`delete` != self) |
| `toolTypes`, `machines`, `vendors`, `identifierCorrections` | Denied | `get`/`list` | `get`/`list` | `get`/`list` | `get`/`list` | `get`/`list`/`create`/`update` | `get`/`list`/`create`/`update` | Full + `delete` |
| `toolMachines` | Denied | `get`/`list` | `get`/`list` | `get`/`list` | `get`/`list` | `R/C/U/D` | `R/C/U/D` | `R/C/U/D` |
| `toolUnits` | Denied | `get`/`list` | `get`/`list` | `R` + 14-field `update` | `R` + 14-field `update` | `R/C` + full `update` | `R/C` + full `update` | Full + `delete` |
| `movementLogs` | Denied | `get`/`list` | `get`/`list` | `get`/`list`/`create` | `get`/`list`/`create` | `get`/`list`/`create` | `get`/`list`/`create` | `get`/`list`/`create` (no `U/D`) |
| `regrindRequests` | Denied | `get`/`list` | `get`/`list` | `R/C` + 6-field `U` (`BELUM_DICATAT`) | `R/C` + 6-field `U` (`BELUM_DICATAT`) | `R/C` + 6-field `U` (`BELUM_DICATAT`) | `R/C` + 6-field `U` (incl. `TERCATAT`) | Full + `delete` |
| `regrindOrders` | Denied | `get`/`list` | `R` + 8-doc-field `U` (`!= SELESAI`) | `R/C` + unrestricted `U` (`!= SELESAI`) | `R/C` + unrestricted `U` (`!= SELESAI`) | `R/C` + unrestricted `U` (`!= SELESAI`) | `R/C` + full `U` (incl. `SELESAI`) | Full + `delete` |
| `problemActions` | Denied | `get`/`list` | `get`/`list` | `R/C` + full `U` (`!= CLOSED`) | `R/C` + full `U` (`!= CLOSED`) | `R/C` + full `U` (`!= CLOSED`) | `R/C` + full `U` (incl. `CLOSED`) | Full + `delete` |
| `approvalRequests` | Denied | `get`/`list` | `get`/`list` | `R/C` (`PENDING`) | `R/C` (`PENDING`) | `R/C` (`PENDING`) | `R/C` + review `U` | `R/C` + review `U` + `D` |
| `auditLogs` | Denied | `get`/`list`/`create` | `get`/`list`/`create` | `get`/`list`/`create` | `get`/`list`/`create` | `get`/`list`/`create` | `get`/`list`/`create` | `get`/`list`/`create` (no `U/D`) |
| `systemSettings` | Denied | `get`/`list` | `get`/`list` | `get`/`list` | `get`/`list` | `get`/`list`/`create`/`update` | `get`/`list`/`create`/`update` | `get`/`list`/`create`/`update` (no `D`) |

---

## 9. Baseline Security Vulnerability Reproduction (`F-01-A` through `F-01-H`)

All 8 adversarial exploit scenarios in `tests/rules/baselineSecurityReproduction.test.ts` succeeded against the unmodified baseline `firestore.rules`, proving reproducibility prior to `UREM-05`:

| ID | Exploit Reproduced Against Baseline Rules | Status | Post-`UREM-05` Target |
| --- | --- | --- | --- |
| `F-01-A` | `WAREHOUSE_OPERATOR` resurrects `SCRAP` unit (`SB-002`) back to `SIAP PAKAI` without creating `movementLogs` | **Reproduced (`PASS`)** | Must fail (`assertFails`) |
| `F-01-B` | `WAREHOUSE_OPERATOR` resets `regrindCount` (`4 -> 0`) and `lifeNo` (`5 -> 1`) directly on `toolUnits/SB-003` | **Reproduced (`PASS`)** | Must fail (`assertFails`) |
| `F-01-C` | `WAREHOUSE_ADMIN` (non-SPV) disables `requireSpvApproval` & `enableOfflineQueue` on `systemSettings/global` | **Reproduced (`PASS`)** | Must fail (`assertFails`) |
| `F-01-D` | `WAREHOUSE_OPERATOR` transitions `PERLU CEK -> SIAP PAKAI` via direct SDK writes while `requireSpvApproval == true` | **Reproduced (`PASS`)** | Must fail (`assertFails`) |
| `F-01-E` | `PRODUCTION_LEADER` directly mutates warehouse `toolUnits`, `regrindOrders`, and closes `problemActions` | **Reproduced (`PASS`)** | Must fail (`assertFails`) |
| `F-01-F` | `WAREHOUSE_OPERATOR` violates `qtySent == unitIdsSent.size()` on `regrindOrders` and rewrites `category`/`unitId`/`description` on `problemActions` | **Reproduced (`PASS`)** | Must fail (`assertFails`) |
| `F-01-G` | `WAREHOUSE_OPERATOR` submits `approvalRequests` where `payload.unitId` / `payload.activity` contradicts top-level metadata | **Reproduced (`PASS`)** | Must fail (`assertFails`) |
| `F-01-H` | Non-admin/non-auditor `PRODUCTION_MANAGER` lists `auditLogs` and `PURCHASING` forges `auditLogs` entries | **Reproduced (`PASS`)** | Must fail (`assertFails`) |

---

## 10. Type Check & Production Build Results

- **`npm run lint` (`tsc --noEmit`):** Exit code `0` (0 TypeScript errors across `src/` and `tests/`).
- **`npm run build` (`vite build`):** Exit code `0` in `2.03s` (`2574 modules transformed`, generated `dist/assets/index-*.js`, `dist/sw.js`, `dist/workbox-afac4cd2.js`).

---

## 11. Testing Limitations

1. **Container Port Collision on `8080`:** Container `nginx` binds `0.0.0.0:8080`, returning `404` to REST rules uploads when Firestore Emulator defaults to `8080`. Emulator port is explicitly set to `127.0.0.1:8085` in `/firebase.json` and `/tests/rules/helpers.ts`.
2. **Absent `.git` Directory:** Local git branch/commit diff verification could not be executed inside the container due to missing `.git`.
3. **Scope Boundary (`UREM-01`):** UI component rendering tests, IndexedDB browser lifecycle tests (`offlineQueue.ts`), and `firestoreService.ts` live-transaction integration tests were intentionally excluded from `UREM-01` and reserved for `UREM-02`, `UREM-03`, `UREM-04`, and `UREM-06`.

---

## 12. Unresolved Baseline Vulnerabilities & Blockers

- All 8 findings `F-01-A` through `F-01-H` remain **live on baseline `firestore.rules`** until `UREM-05` is approved and implemented.
- **Deployment Sequencing Blocker:** `UREM-05` (`firestore.rules` hardening) **must not** be deployed ahead of `UREM-06` (`lastTransactionId` payload updates and chunk size caps `<= 10–15` units), or legitimate single/batch workflows will fail rule checks.

---

## 13. Integrity & Non-Modification Confirmation

Confirmed unchanged during `UREM-01`:
- `/firestore.rules` — **Untouched**
- All files under `/src/` (business logic, services, context, UI pages/components) — **Untouched**
- `/firebase-applet-config.json` & live Firebase production project — **Untouched**
- `/.github/workflows/deploy-pages.yml` — **Untouched**
- No git commits or pushes executed.

---

## 14. Readiness Recommendations for `UREM-02` & `UREM-05`

1. **Ready for `UREM-02`:** Add unit tests alongside `UREM-02` covering multi-unit `identNr` payload construction (`ToolUnitsPage` helper) and offline `OfflineMovementDraft` `specificationSnapshot`/`toolCode` serialization/fallback.
2. **Ready for `UREM-05` + `UREM-06`:** Before applying rule changes in `UREM-05`:
   - Confirm plant-owner policy on removing `PRODUCTION_LEADER` from `isOperator()` (`F-01-E`).
   - Flip the 8 `assertSucceeds` calls in `tests/rules/baselineSecurityReproduction.test.ts` to `assertFails` and add legitimate-workflow parity tests (`updateToolUnitMeta`, chunked `<=10–15` batch send/receive, SPV-approved `SCRAP` / `LOLOS CEK KARAT`, `masterImport`).
