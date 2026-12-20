<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/img/logo-dark.png">
    <img src="docs/img/logo.png" alt="AQUA-GRID" width="420">
  </picture>
</p>

<h3 align="center">Decision support for sea-cage fish farms</h3>
<p align="center">Limits first. A person decides. Every decision is kept.</p>

<p align="center">
  <a href="https://ahmet-selahaddin-topbas.github.io/aqua-grid/"><b>Try the panel</b></a> &nbsp;·&nbsp;
  <a href="docs/AQUA-GRID-Project-Record.pdf"><b>Project record (PDF)</b></a> &nbsp;·&nbsp;
  <a href="#how-it-works">How it works</a> &nbsp;·&nbsp;
  <a href="#run-it-yourself">Run it yourself</a>
</p>

<p align="center">
  <a href="https://github.com/Ahmet-Selahaddin-Topbas/aqua-grid/actions/workflows/tests.yml"><img alt="tests" src="https://github.com/Ahmet-Selahaddin-Topbas/aqua-grid/actions/workflows/tests.yml/badge.svg"></a>
  <img alt="status: research prototype" src="https://img.shields.io/badge/status-research%20prototype-orange.svg">
  <img alt="version 0.3.0" src="https://img.shields.io/badge/version-0.3.0-lightgrey.svg">
  <img alt="license: not yet decided" src="https://img.shields.io/badge/license-not%20yet%20decided-lightgrey.svg">
</p>

## The question

**When part of a fish farm's data is missing, can it still make a good decision it can defend — without trading the environment against the economy?**

## What AQUA-GRID is

AQUA-GRID is decision-support software for sea-cage fish farms raising European seabass and gilthead seabream. It runs on the readings a farm already takes, with no new hardware: the operator types them in or imports a CSV file — water temperature, dissolved oxygen, biomass, a lab result.

For each decision, AQUA-GRID checks the data, rates every possible action against environmental and quality limits, recommends one where it honestly can, and records what the person then decided and did. The **operator** decides on the farm; the **manager** follows the decisions and the operation's rhythm, also from a phone.

It covers four decision areas:

| Area | The question it answers | In this version |
|---|---|---|
| **Feeding** | Should we feed this cage today, and how much? | Works end to end on synthetic demo data |
| **Microplastic / quality** | What did the lab find in this sample, and how do we record and report it? | Records assessments; applies no threshold, as there is no regulatory one to apply |
| **Value creation** | Should this harvest be sold whole or processed? | Designed, not yet active |
| **Marine capacity** | How much nitrogen and phosphorus pressure can this site take? | Designed, not yet active |

Every decision is kept in the farm's **Decision Library**: an append-only record of what was recommended, what the person chose and why, and what happened next. Over time it becomes the farm's own operating memory.

## Why it matters

Feed the fish do not eat is money lost, and it sinks to the seabed as nitrogen; a better feeding decision fixes both. Most small farms in the Aegean and the Mediterranean cannot afford the sensor systems and decision software that larger producers use, and their data is often incomplete. AQUA-GRID is built for them: it makes the best decision it can with the data there is, and says plainly what it could not check.

It started as team FourLeaf's entry to the EU Climate Ideathon 2026, where it placed **3rd of 8 teams** at the Mersin local final ([verification](https://euclimateideathon.com/dogrula/EUCI-E3EW-D6HK)). This repository holds the working decision core built after the ideathon, as project TB-R02 of TOPBASCH Systems Lab.

## A decision, in one card

This is what the operator sees. Every recommendation arrives as a **Decision Card**: the options, how each one was rated, the data behind it, and the rule set that produced it.

<p align="center">
  <img src="docs/img/decision-card-2x.png" alt="A Decision Card from the synthetic demo farm: Ration 1 is RED and not feasible, Ration 2 is AMBER and recommended, Ration 3 is GREEN and ranked second; both acknowledgements are ticked, so the operator can approve Ration 2, or revise or reject it with a reason" width="900">
</p>

- **Ration 1** breaks a limit, so it is marked RED and never offered.
- **Ration 2** is recommended, but its AMBER caution and the estimated biomass must be acknowledged before anyone can approve it.
- **The operator** approves, revises or rejects, always with a reason. The card, the choice and what was actually done go into the Decision Library.

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/img/how-it-works-dark.png">
    <img src="docs/img/how-it-works-light.png" alt="Four steps: data and data gate, limits first, then preferences, the person decides and the memory keeps it" width="900">
  </picture>
</p>

<details>
<summary><b>Methods in detail</b></summary>

- **Data gate.** Six checks on every observation: missing, unit, range, timestamp, source quality, cross-variable. Each value keeps its data status (measured, derived, estimated or proxy). An estimated input can be used only if a governance rule allows it, and then the operator must acknowledge it.
- **Limits before preferences.** Environment and Quality rate each option GREEN, AMBER or RED; RED removes the option, AMBER keeps it with a caution. Production and Economy compare only what remains, and only through a registered, approved method.
- **Honest gaps.** When a check cannot be made, the result says so, for example *GREEN · PARTIAL — carrying capacity not assessed*. Carrying capacity is never estimated; N/P pressure has no method and is always *unavailable*.
- **Lifecycle.** Fourteen states from draft to closed, including HOLD, re-run on current data, rejection, choice without ranking and external actions.
- **Governance.** Six roles; who must approve depends on the kind of change. Nobody approves their own change. Rule sets are versioned and never edited in place.
- **Integrity.** Database triggers refuse edits and deletions of decision records, and each audit event carries a hash of the previous one, so a change is detectable. This is an integrity check, not an absolute guarantee: the chain is not anchored outside the system.
- **Verification.** 119 unit and integration tests (including a property-based test that a RED option is never feasible) and 9 browser tests, run against both the server version and the single-file panel.
</details>

## Try it

Open the [online panel](https://ahmet-selahaddin-topbas.github.io/aqua-grid/). Or, with no internet and no installation: *Code → Download ZIP*, unzip, and double-click **`docs/index.html`**. It is one file and runs entirely in your browser. Your changes stay on your computer; *Reset demo data* in the sidebar starts over.

The synthetic demo farm has four cages, each set up to show one kind of outcome:

| Cage | Situation | What AQUA-GRID does |
|---|---|---|
| **A** | Three feeding rations: too large, borderline, modest | Recommends the borderline ration with an AMBER caution. The large one is RED and never offered |
| **B** | Dissolved oxygen reading missing | Puts the decision on **HOLD**. Add the reading, then re-run: a new, linked decision; the held one is never edited |
| **C** | Low dissolved oxygen | Finds **no feasible option** and recommends nothing. An external action can be recorded |
| **D** | No approved way to rank the options | **Feasible, unranked.** The operator may choose, labelled *not recommended by AQUA-GRID*, or close without a choice |

Switch user under *Acting as* to see the six roles at work: a Manager cannot approve a decision, and only the Data Steward can allow an estimated input. On any decision, *Download PDF* prints its card; on the Audit trail, *Download data* exports the farm's records with a script that re-checks the hash chain.

## Status and scope

> **A research prototype.** The software is implemented and tested. It is **not scientifically validated, not tested with field data and not ready for operational use**: every threshold, score and value in it is synthetic and exists only to exercise the software.

| It does | It does not |
|---|---|
| Check every input and stop on missing critical data | Use real farm data |
| Apply environmental and quality limits before anything else | Contain validated feeding rules, limits or carrying capacities; each is an [open requirement](docs/technical/OPEN_REQUIREMENTS.md) |
| Compare options only with an approved method | Detect microplastics itself; the team's detection model is a separate tool and results are only recorded here |
| Keep every decision, reason and outcome in the Decision Library | Learn on its own; every rule change goes through governance |
| Export a farm's records and print any decision | Decide for anyone |

## Read more

- [**Project record**](docs/PROJECT_RECORD.md) ([PDF](docs/AQUA-GRID-Project-Record.pdf)): where the idea came from, how it changed, what was built, what is validated and what is not
- [**Implementation status**](docs/technical/IMPLEMENTATION_STATUS.md): every capability and its state
- [**Open requirements**](docs/technical/OPEN_REQUIREMENTS.md): what blocks real-farm use, and what would unblock it
- [**AI use**](AI_USE.md): how AI tools were used, and who did what

## Run it yourself

Built with TypeScript, Fastify, SQLite and React. Needs Node.js 22.13 or newer; no API keys, no external service.

```
git clone https://github.com/Ahmet-Selahaddin-Topbas/aqua-grid.git
cd aqua-grid
npm install
npm run db:reset      # fresh synthetic demo farm
npm run dev           # API on :4000, panel on http://localhost:5173
npm test              # 119 tests, about half a minute
```

Browser tests, building the single-file panel, data export and Windows troubleshooting: [docs/technical/INSTALL.md](docs/technical/INSTALL.md).

<details>
<summary><b>Where things are</b></summary>

```
aqua-grid/
├── docs/
│   ├── index.html                the panel: one self-contained file
│   ├── PROJECT_RECORD.md         project record (also as PDF)
│   ├── technical/                install, API, data model, status, requirements, tests
│   └── img/                      images used on this page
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
├── AI_USE.md · CHANGELOG.md · CITATION.cff
└── NOTICE · licenses/            third-party notices, font licences
```

Technical documents: [API](docs/technical/API.md) and [OpenAPI](docs/technical/openapi.json) · [data model](docs/technical/DATA_MODEL.md) · [test report](docs/technical/TEST_REPORT.md) · [technology choices](docs/technical/ADR-001-TECHNOLOGY-STACK.md)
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
