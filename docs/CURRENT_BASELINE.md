# Current baseline

Updated: 2026-11-30 (Asia/Shanghai)

## Version and Git

- Application version: v1.2.6.
- Formal Annotated Tag: `release/v1.2.6`.
- Private pre-public release Commit: `b3e42d83b04d644881074d9902f5d1276fdeee67`.
- Public sanitized equivalent Commit: `167795cb503826f6828c0487b7b8471e46aa5574`.
- Local branch: `main`.
- GitHub first publication: **pending at this documentation checkpoint**. Do not claim remote publication until repository creation, push and clean-clone verification complete.

The Commit ID changed because first-publication history cleanup replaced production identifiers and removed a private prototype. A verified offline Bundle and mapping are intentionally outside this public repository. Tag names/messages and development topology are preserved.

## Database

- Line database: independent `lineatlas.db`, schema 7.
- Accounting database: independent `accounting.db`, schema 1.
- Accounting key: separate Fernet key file and recovery copy.
- No cross-database foreign keys or automatic synchronization.

## Completed capability

- Business-line-centered Route list, person projection, global search and fixed addition order.
- Ordered base steps, optional asset references, AI/full split modes, multiple outputs and automatic empty draft.
- Cytoscape relation graph, direct editing, touched-position preservation and light-blue palette.
- IP identity CRUD and hidden desktop/touch Tooltip.
- Grouped navigation and independent accounting Resource/Merchant system.
- Server/Merchant views, search, CRUD, due alerts and authenticated password reveal.
- Separate database migrations and backup/restore.

## Runtime architecture

Vue SPA → Caddy HTTPS → loopback Uvicorn/FastAPI → two SQLite databases. systemd manages application and daily backup timer. Public docs intentionally omit all actual production addresses and data.

## Verified v1.2.6 delivery status

The private formal delivery report recorded:

- Backend: 43 PASS.
- Frontend type check / production build: PASS (existing large bundle warning).
- Desktop Chromium 1440×900: PASS.
- Mobile touch Chromium 390×844: PASS.
- Both database integrity checks: ok; foreign key violations: 0.
- Test residue: 0.
- Real iOS Safari: NOT TESTED.

First-publication current-tree and clean-clone results will replace the pending section after they actually run.

## Known limitations

- Real iOS Safari has not been tested on a physical device.
- Vite reports a main bundle larger than 500 kB; no runtime/build failure, but code splitting remains future work.
- Accounting has no external notifications, payments, automatic renewal, external sync or key-rotation UI.
- Login rate limiting is in-process and intended for the current private deployment scale.
- No formal open-source license has been selected.

## Next recommendations

1. Complete and verify first public publication/CI, then update this file with remote main and Tag counts.
2. Add physical iOS Safari acceptance when a device is available.
3. Evaluate Vite route/component chunking as a dedicated performance task.
4. Design tested Fernet key rotation before adding any rotation UI.
