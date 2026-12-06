# BladeTrack Test Harness (UREM-01)

Automated unit and Firebase Firestore Security Rules Emulator test suites.

## Prerequisites

- **Bun** (`>= 1.x`) and **Node.js** (`>= 22.x`)
- **Java Runtime (`>= 21`)** — required by `firebase-tools` (`emulators:exec`)
- **Firebase CLI** (`firebase --version`)

## Isolation & Safety Guarantees

- Rules tests connect **strictly** to the local Firestore Emulator (`127.0.0.1:8085`, chosen to avoid container port 8080 collisions) using the isolated project ID `demo-bladetrack` configured in `/firebase.json`.
- `tests/rules/helpers.ts` never imports `/firebase-applet-config.json` and **fails loudly** if `FIRESTORE_EMULATOR_HOST` is missing, points outside `127.0.0.1`/`localhost`, or if the emulator port is unreachable.

## Local Run Commands

```bash
# 1. Run domain & security helper unit tests
bun run test:unit

# 2. Run Firestore Rules Emulator tests (auto-starts & tears down isolated emulator)
bun run test:rules

# 3. Run full test suite (unit + Firestore Rules Emulator)
bun run test

# 4. Type check & production build check
npm run lint
npm run build
```

## Directory Layout

- `tests/unit/domain.test.ts` — `ACTIVITY_RULES`, state transition guards, `SCRAP` terminal state, safety stock classification, aging/SLA, and RBAC helpers.
- `tests/unit/security.test.ts` — Excel formula-injection neutralization (`sanitizeExcelCell`, `sanitizeExcelRows`) and HTTP(S) URL sanitization (`sanitizeHttpUrl`, `isSafeHttpUrl`).
- `tests/rules/helpers.ts` — Fail-fast emulator guard, 10-role test identities, and 14-collection baseline fixture seeder.
- `tests/rules/rbacMatrix.test.ts` — Unauthenticated/unverified/inactive/bootstrap checks + 10-role permission matrix across all collections in `firestore.rules`.
- `tests/rules/baselineSecurityReproduction.test.ts` — Adversarial `Baseline Security Vulnerability Reproduction` suite reproducing findings `F-01-A` through `F-01-H` against the unmodified baseline rules (designed to flip to rejection once `UREM-05` lands).
