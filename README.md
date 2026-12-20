<p align="center">
  <img src="docs/img/hero.png" alt="AQUA-GRID: decision support for sea-cage aquaculture. Can a fish farm make a defensible decision when part of its data is missing?" width="100%">
</p>

<p align="center">
  <a href="https://ahmet-selahaddin-topbas.github.io/aqua-grid/"><b>Open the panel</b></a> &nbsp;·&nbsp;
  <a href="docs/AQUA-GRID-Project-Record.pdf"><b>Project record (PDF)</b></a> &nbsp;·&nbsp;
  <a href="#how-it-works">How it works</a> &nbsp;·&nbsp;
  <a href="#try-it-yourself">Try it yourself</a>
</p>

<p align="center">
  <a href="https://github.com/Ahmet-Selahaddin-Topbas/aqua-grid/actions/workflows/tests.yml"><img alt="tests" src="https://github.com/Ahmet-Selahaddin-Topbas/aqua-grid/actions/workflows/tests.yml/badge.svg"></a>
  <img alt="status: research prototype" src="https://img.shields.io/badge/status-research%20prototype-orange.svg">
  <img alt="version 0.3.0" src="https://img.shields.io/badge/version-0.3.0-lightgrey.svg">
  <img alt="license: not yet decided" src="https://img.shields.io/badge/license-not%20yet%20decided-lightgrey.svg">
</p>

## Welcome

Thanks for stopping by. AQUA-GRID started as a four-person team project in the EU Climate Ideathon 2026 and placed third at the Mersin local final. It starts from one belief: a fish farmer should not have to choose between the environment and the economy. Feed the fish do not eat is money lost, and it sinks to the seabed as nitrogen. A better feeding decision fixes both.

This repository is the working decision-support core built after the ideathon. You can try it in two minutes, follow the reasoning in five, and check every rule yourself.

## The question

> When a sea-cage farm has to decide something today — how much to feed, whether a lab result matters — can it get a recommendation that respects environmental limits, says plainly what it could not check, and leaves the decision to a person?

AQUA-GRID answers with a **Decision Card**, not a black box. Environmental and quality limits are applied first; only the options still allowed are compared; missing data stops the decision instead of being guessed; and the operator approves, revises or rejects it with a reason. Every decision is kept, with its context and outcome, in an append-only **Decision Library**.

## Start here

Read in this order. Each step stands on its own, so stop whenever you have what you need.

| Step | Read | What you get | Time |
|---|---|---|---|
| **1** | [The online panel](https://ahmet-selahaddin-topbas.github.io/aqua-grid/) | A synthetic demo farm. Open a recommendation, approve or reject it, put a decision on HOLD and resolve it | 2 min |
| **2** | [How it works](#how-it-works) and [Try the demo](#try-the-demo), below | The decision logic in four steps and what each demo case shows | 5 min |
| **3** | [Project record](docs/PROJECT_RECORD.md) ([PDF](docs/AQUA-GRID-Project-Record.pdf)) | Where the project came from, what was built, what is validated and what is not | 15 min |
| **4** | [Run it yourself](#try-it-yourself) | The full app and the test suite on your own computer | 15 min |
| **5** | [AI_USE.md](AI_USE.md) | How AI tools were used, and who did what | 2 min |

## At a glance

| **Project** | AQUA-GRID (v0.3.0): a decision-support system for Mediterranean sea-cage aquaculture (seabass and seabream) |
|---|---|
| **Type** | Research prototype: a working, tested software core; all data is synthetic |
| **Origin** | EU Climate Ideathon 2026 · Mersin local final, **3rd of 8 teams** · team FourLeaf · [official verification](https://euclimateideathon.com/dogrula/EUCI-E3EW-D6HK) |
| **Method** | Deterministic rules (R0–R15) · six-check data gate with HOLD · limits before preferences · six-role governance with versioned rule sets · append-only decision memory with a SHA-256 hash chain ([details below](#methods-in-detail)) |
| **Built with** | TypeScript, Fastify, SQLite, React; the same engine also runs in a single HTML file |
| **Part of** | TOPBASCH Systems Lab · TB-R02 |

> **Status.** A research prototype. The software is implemented and covered by 119 automated tests and 9 browser tests. It is **not scientifically validated, not tested with field data and not ready for operational use**: every threshold, score and load in it is synthetic and only exercises the software. The team's microplastic detection model is a separate tool and is not integrated here.

<p align="center">
  <img src="docs/img/panel-overview.png" alt="The AQUA-GRID panel overview for the synthetic demo farm: figures awaiting action, the action queue, latest cage readings and recent decisions" width="760">
</p>

## What it does, and what it does not

**It does**

- Check every input before a decision: unit, range, time, source quality, consistency; put the decision on **HOLD** if critical data is missing
- Rate every option against environmental and quality limits (GREEN / AMBER / RED) before comparing anything else; a RED option is never recommended
- Compare the remaining options only with an approved method, and say so when none exists
- Record the human decision, the reason, what was actually done and the outcome, and keep it all in the Decision Library
- Let anyone re-check the audit chain, export a farm's records, and print any decision as a PDF

**It does not**

- Use real farm data. Everything in the demo is synthetic
- Contain scientifically validated feeding rules, environmental limits or carrying capacities. It refuses to invent them; each is listed as an [open requirement](docs/technical/OPEN_REQUIREMENTS.md)
- Detect microplastics itself. Detection results are recorded, not computed
- Learn on its own. Any change to a rule goes through an approved, versioned governance step
- Decide for anyone. It supports a decision; a person makes it

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/img/how-it-works-dark.png">
    <img src="docs/img/how-it-works-light.png" alt="How AQUA-GRID works in four steps: data and data gate, limits first, then preferences, person decides and the memory keeps it" width="860">
  </picture>
</p>

### Methods in detail

- **Data gate.** Six checks on every observation (missing, unit, range, timestamp, source quality, cross-variable). Each value keeps its data status: measured, derived, estimated or proxy. An estimated input can be used only if a governance rule allows it, and then the operator must acknowledge it
- **Limits before preferences.** Environment and Quality return GREEN, AMBER or RED per option; RED removes the option, AMBER keeps it with a caution the operator must acknowledge. Production and Economy compare only what remains, and only through a registered, approved method
- **Honest gaps.** When a check cannot be made, the result says so (for example *GREEN · PARTIAL — carrying capacity not assessed*). Carrying capacity is never estimated; N/P pressure has no method and is always *unavailable*
- **Branch-aware lifecycle.** Fourteen states, from draft to closed, including HOLD, re-run on current data, rejection, choice without ranking and external actions
- **Governance.** Six roles; who must approve depends on the kind of change. Nobody approves their own change; rule sets are versioned and never edited in place
- **Integrity.** Database triggers refuse edits and deletions of decision records; each audit event carries a hash of the previous one, so a change is detectable. This is an integrity check, not an absolute guarantee: it is not anchored outside the system
- **Verification.** 119 unit and integration tests (including a property-based test that a RED option is never feasible) and 9 browser tests, run against the server version and the single-file panel

## Try the demo

The demo farm has four cages, each set up to show one kind of outcome.

| Cage | Situation | What the system does |
|---|---|---|
| **A** | Three feeding rations: one too large, one borderline, one modest | **Recommends** the borderline ration with an AMBER caution; the large one is RED and never offered. Approval needs two acknowledgements |
| **B** | Dissolved oxygen reading missing | **HOLD.** Add the reading from the action queue, then *re-run with current data*: a new, linked decision; the held one is never edited |
| **C** | Low dissolved oxygen | **No feasible option.** Nothing is recommended; an external action can be recorded |
| **D** | No approved way to rank the options | **Feasible, unranked.** The operator may choose with the label *not recommended by AQUA-GRID*, or close without a choice |

Switch user under *Acting as* (bottom of the sidebar) to see the six roles: a Manager cannot approve a decision; only the Data Steward can approve accepting an estimated input for a decision. The demo also has a microplastic assessment (recorded, no threshold) and two decision areas that are designed but refuse to run.

## Where things are

| Step | Folder or file | What it holds |
|---|---|---|
| 1 | `docs/index.html` | The panel: one self-contained file, works offline |
| 3 | `docs/PROJECT_RECORD.md`, `docs/AQUA-GRID-Project-Record.pdf` | Project history, architecture, capability and validation matrix, limits |
| 4 | `apps/`, `packages/`, `database/` | The API, the web panel, the decision engine and its parts, the database schema |
| 4 | `docs/technical/` | How to run and test it, API, data model, implementation status, open requirements, test report |
| 5 | `AI_USE.md` | How AI tools were used in this project |
| – | `CITATION.cff`, `NOTICE`, `licenses/` | How to cite; third-party notices and font licences |

## Try it yourself

**Panel.** Use the [online panel](https://ahmet-selahaddin-topbas.github.io/aqua-grid/), or run it on your own computer: on this page choose *Code → Download ZIP*, unzip it and double-click `docs/index.html` (one file, no server, no installation, works offline). Your changes stay in your browser; *Reset demo data* in the sidebar starts over.

**Full app and tests.** Needs Node.js 22.13 or newer.

```
git clone https://github.com/Ahmet-Selahaddin-Topbas/aqua-grid.git
cd aqua-grid
npm install
npm run db:reset      # fresh synthetic demo farm
npm run dev           # API on :4000, panel on http://localhost:5173
npm test              # 119 tests, about half a minute
```

Browser tests, the single-file build, data export and troubleshooting: [docs/technical/INSTALL.md](docs/technical/INSTALL.md).

<details>
<summary><b>Full file tree</b></summary>

```
aqua-grid/
├── README.md
├── AI_USE.md                     how AI tools were used
├── CHANGELOG.md
├── CITATION.cff                  how to cite this work
├── NOTICE · licenses/            third-party notices, font licences
│
├── docs/
│   ├── index.html                the panel: one self-contained file
│   ├── PROJECT_RECORD.md         project record (also as PDF)
│   ├── img/                      images used on this page
│   └── technical/                install, API, data model, status, requirements, tests
│
├── packages/
│   ├── domain/                   types, contracts, decision-type registry
│   ├── validation/               the six-check data gate
│   ├── decision-engine/          deterministic rules R0–R15
│   ├── governance/               approval matrix and change classes
│   └── modules/                  formulas and the method registry
│
├── apps/
│   ├── api/                      REST API, services, SQLite, demo seed
│   └── web/                      the panel (React) and its single-file build
│
├── database/migrations/          schema and append-only triggers
├── e2e/                          browser tests
└── scripts/                      dev and build helpers
```
</details>

<details>
<summary><b>Technical documents</b></summary>

- [INSTALL.md](docs/technical/INSTALL.md): run, test, build, export, troubleshoot
- [IMPLEMENTATION_STATUS.md](docs/technical/IMPLEMENTATION_STATUS.md): capability by capability, and the Decision Card checklist
- [OPEN_REQUIREMENTS.md](docs/technical/OPEN_REQUIREMENTS.md): what blocks real-farm use, and what would unblock it
- [API.md](docs/technical/API.md) and [openapi.json](docs/technical/openapi.json): the REST API
- [DATA_MODEL.md](docs/technical/DATA_MODEL.md): tables and append-only rules
- [TEST_REPORT.md](docs/technical/TEST_REPORT.md): test runs
- [ADR-001-TECHNOLOGY-STACK.md](docs/technical/ADR-001-TECHNOLOGY-STACK.md): technology choices
</details>

<details>
<summary><b>Next steps</b></summary>

- A literature-based set of candidate feeding values for gilthead seabream, entered as candidates and only through governance
- Academic review of the methods and values
- A pilot on one farm, once the basis has been shown on a small scale
- A data-sharing layer (anonymised export, consent records, aggregation) as a separate, tested step
</details>

## Acknowledgements

Thanks to the FourLeaf team, to the two mentors assigned by the EU Climate Ideathon 2026, and to the programme organisers. The AQUA-GRID name and logo were designed by the FourLeaf team.

## License

**Not yet decided.** A license will be chosen before public release, once the team's contributions and the rights to the name and logo are settled. Until then, no license is granted. Bundled fonts are under the SIL Open Font License 1.1 ([`licenses/`](licenses/), [NOTICE](NOTICE)). To cite this project, see [CITATION.cff](CITATION.cff).
