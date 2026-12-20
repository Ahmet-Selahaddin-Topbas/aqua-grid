# Changelog

## v0.3.0 — 20 December 2026 (first repository release)

- Data export: one zip per farm with decisions and observations (CSV), the whole audit trail (JSON), a dependency-free script that re-verifies the hash chain, a full JSON bundle, and the SQLite database in the single-file panel. Exporting writes nothing.
- Decision Card as PDF, written from the stored record.
- Visual refinement of the panel; logo in the sidebar.
- Project record, AI-use statement, font license texts, citation file. (The project license is decided at public release.)
- Repository layout: a shorter README with a reading path; the panel as one file at `docs/index.html`; the project record also as PDF; technical documents in `docs/technical/`; a test workflow that also checks the committed panel is the one the source builds.

## v0.2 — 6 December 2026

- Working system behind the approved panel design: Overview, Data & Validation, Decision Workspace, Decision Library, Decision Card, Governance, Farm Performance, Audit trail.
- HOLD resolution by re-running on current data as a new linked decision.
- Single-file panel that runs fully in the browser.

## v0.1 — 1–5 December 2026

- Greenfield build against Architecture Review v0.3.3 and Governance Decision Memo v0.4: domain model, data gate, decision engine (R0–R15), human decision flow, governance, append-only Decision Library with hash-chained audit trail, REST API with OpenAPI.
