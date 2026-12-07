# Work Log 0.2.14 release audit

This audit uses synthetic records and separate temporary data directories. It does not read or modify the developer's personal journal. Passing a mock provider test does not establish a real provider's latency or interpretation accuracy.

## Verified application behavior

- Core logic: 125 tests passed after integration, including recurring plan edits/deletions, dependencies, completion-to-record synchronization, missed plans, deadline counts, reminder rules, reports, privacy and persistence.
- Capture: provider transport and error classification tested against a local HTTP mock using the actual curl path. Separate browser checks cover stale responses, cancellation, input methods, draft migration, manual edits, date changes, time intervals, offline fallback, dependency mapping and save failure recovery.
- CRUD and backup: create/edit/save, attachment upload, delete/undo, completion/reopen, byte-preserving attachment backup/import, date exploration, responsive layouts and reduced motion passed in isolated browser tests.
- Settings: Edge and WebKit checks passed for language-specific fonts, localized copy, preserved drafts and attachments, and safe rendering of user content. Theme verification covers 32 palette/mode/engine combinations.
- Synchronization: two-window Edge and WebKit checks passed for background refresh, draft/focus retention, stale revision retries, conflict preservation and exactly one synchronized record.
- Motion: short uniform presses and dialogs, interrupted/reversed folds, dialog reopening, page/list/chart transitions and reduced motion passed. Task rows become transparent before following rows move.
- Window controls: first-use address dialog, calendar, backup and nested dialogs retain working window actions during entry animation and clipped scrolling; six pages checked at 1280, 900 and 620 px.

## Native and release verification

Release workflow [47819718904](https://github.com/Benjamin-can-fly/I-swear-I-did-work/actions/runs/47819718904) passed on source commit 28dc0bfbd030f192d0836345d13a67ca7992c5f0. Windows, native Apple-silicon macOS and native Intel macOS checks all passed, including the Mac packaged-app smoke checks. [Release v0.2.14](https://github.com/Benjamin-can-fly/I-swear-I-did-work/releases/tag/v0.2.14) contains the Windows installer, both Mac PKG/DMG pairs, checksums and the updated four-page guide. The local Windows installation was updated without launching the app; 95 installed files matched staging and the personal journal hash was unchanged. These results cover the tested paths, not a guarantee of zero defects.

Native Windows checks on the final 0.2.14 staging build passed in standalone and reused-server modes: saving, exact deadline editing/rejection, generated PDF, icon/preferences, data location and shutdown. An earlier 0.2.13 run failed to produce a shared-mode result; its repeat and the final build both passed. This does not prove that startup is always reliable. The final 0.2.14 installer was built from the same source and passed the runtime privacy scan.

In the final two Windows test runs the first frame appeared at 1.847 s and 1.339 s; readiness was recorded at 7.955 s and 5.449 s. These isolated test profiles do not establish fully interactive startup within two seconds.

Real macOS WKWebView checks reproduced blocked deadline edits: native validation dispatched invalid events for a CSS-hidden time mirror. The visible segmented controls already own validation, so the two deadline mirrors are now hidden value fields. FormData values, visible partial-time rejection and other native field validation are retained. The local WebKit regression verifies these invariants and normal/reduced motion; real macOS tests use trusted AppKit pointer events and never count the diagnostic validation bypass as a pass. Mac selects also use a flat appearance, and empty native date controls no longer receive a duplicate hint. The verified build workflow runs each native architecture before release; its final job results and published assets are authoritative.

No live provider key was supplied. No real cloud-model latency or semantic-quality test was performed, and no new provider was enabled. The native reminder bridge is tested in test mode; an actual Windows notification banner is not claimed as visually verified. No two-second startup guarantee is made.

## Rollback

Pre-change sources are retained locally under rollback/release-root-20261207-194900, rollback/release-capture-20261207-194438, rollback/release-motion-20261207-194242 and rollback/release-logic-20261207-194455. Git commit 4f6dc3d is the previous uploaded source baseline. Personal data is separate from application files and must not be replaced during rollback.
