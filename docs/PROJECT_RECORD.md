# AQUA-GRID — Project Record

**TOPBASCH Systems Lab · TB-R02**
Researcher and project lead: Ahmet Selahaddin Topbaş
Record date: 20 December 2026 · Software baseline: v0.3.0

This record tells where AQUA-GRID came from, what it is today, and what is still open. The technical documents in this folder describe *how* the software works. This record describes *why* it was built the way it was. It keeps four things apart: the research history, the current state of the product, what has been tested, and what is still a plan.

**Evidence labels used in this record**

| Label | Meaning |
| --- | --- |
| **[D]** Documented | Backed by a concrete source: the source code, the test suite, a project document, or an official record |
| **[U]** User-confirmed | Confirmed directly by the researcher during the preparation of this record |
| **[R]** Reconstructed | Rebuilt from earlier working conversations or from several sources together |

---

## A. Project overview

**In one sentence.** AQUA-GRID is a research prototype of a decision-support system, designed to help open-sea fish farms that cannot afford expensive sensor systems make operational decisions that are explainable, approved by a person, and kept inside environmental limits — even when part of the data is missing. [U] Today it runs only with synthetic data and none of its methods is scientifically validated. [D]

**The idea behind it.** A farmer should not have to choose between the environment and the economy. Feeding is the clearest example: feed that the fish do not eat costs money, sinks to the seabed and adds nitrogen to the water. Feeding well fixes both problems at once. AQUA-GRID is built to find decisions of that kind and to show why they are good. [U]

| | |
| --- | --- |
| **Domain** | Mediterranean sea-cage aquaculture (European seabass and gilthead seabream) |
| **Users** | Farm operators (make and carry out decisions) and farm managers (follow operations and results) |
| **Origin** | EU Climate Ideathon 2026 — Mersin local final, 3rd place of 8 teams, team FourLeaf ([result verification](https://euclimateideathon.com/dogrula/EUCI-E3EW-D6HK)) |
| **What exists today** | A working, tested decision-support core: decision engine, data gate, human decision flow, governance, append-only Decision Library with a hash-chained audit trail, REST API, web panel, single-file offline panel, data export |
| **Status** | Technically implemented and tested. **Not scientifically validated, not tested with field data, not ready for operational use.** All data in the system is synthetic. |

---

## B. Genesis and context

### B.1 The real-world problem

Türkiye is the main external supplier of farmed seabass to the European Union: in 2024, 98% of the EU's imports of fresh seabass from outside the EU came from Türkiye (EUMOFA, E-03). [D] This fish is grown mainly in sea cages; land-based production is a fraction of sea-cage volumes (Eurofish Magazine 6/2021, citing Özden et al.). [D]

The team's working observation was that farms already have data — feeding records, oxygen readings, laboratory results, prices — but that this information does not come together at the moment a decision is made. Production, environment, quality and economy are followed separately. The decision needs them together. The ideathon pitch summarised this as *"The data exists. The decision is fragmented."* [D: final presentation, slide 2; E-21]

### B.2 Chronology

| When (2026) | What happened | Evidence |
| --- | --- | --- |
| 26 Jun – 13 Jul | Applications to the EU Climate Ideathon 2026 (an EU-funded programme run with TOBB; 18 cities). Results announced to applicants on 20 July. | [U] |
| Late Jul – mid Aug | The idea takes shape through team discussions. Ahmet proposed it. The project name AQUA-GRID and the first description are entered on the official ideathon platform on **31 July**, under the theme *Clean Energy and Resource Efficiency*. | [U] [D: platform record] |
| Aug | **First focus: closed, land-based aquaculture (recirculating systems).** The first description is an AI-supported platform that reduces energy use (pumps, blowers, filtration) while keeping water quality safe. The official project canvas is written in this frame. | [D: Blueprint v2, project canvas] |
| Aug | A microplastics angle is added. A teammate's existing computer-vision model (Roboflow, YOLO-based) recognises microplastic particles in microscope images of samples. It becomes the planned detection input. | [D: Blueprint v2, D-01] |
| Aug | Two mentors are assigned by the programme. The project is shared with experts by e-mail (see B.4). | [U] |
| Late Aug – early Sep | **The turning point.** In a mentor meeting the team could not answer a basic question about the farming environment. Follow-up research showed that Turkish seabass and seabream are grown mainly in sea cages on the Aegean and Mediterranean coasts, with land-based production only a fraction of that volume (Eurofish, 2021), and that this is the production exported to Europe. A closed-system product would serve a small part of the sector. The focus moves to open-sea cage farms. | [U] [R] |
| 7 Sep | Pivot Brief v1.0: *"Don't build a smarter farm. Make the existing farm smarter."* Four decision points: feeding, marine capacity (N/P), value creation, microplastics. | [D] |
| 10–12 Sep | Presentation material blueprints v1.2 and v2.0 FINAL, process flow v4.0, architecture guide for the team, evidence register. The principle *"No source, no formula. No formula, no score. No score, no decision effect."* is written down. | [D] |
| 23 Sep | **Mersin local final. AQUA-GRID (team FourLeaf) places 3rd of 8 teams.** The Mersin winner went on to the national final (Antalya, COP31, November). | [D: official verification page] [U] |
| 1 Dec | After the ideathon: architecture review (v0.1 → v0.3.3) and governance decision memo (v0.1 → v0.4) for a working MVP. The researcher rules on every open governance question in writing (rulings TR-14 to TR-19). | [D] |
| 1–6 Dec | The MVP is built from scratch against those two documents. The panel design is approved first, then the working system is built behind it. | [D] |
| 20 Dec | Data export and Decision Card PDF added. This record is prepared. | [D] |

### B.3 The team

AQUA-GRID began as a four-person, multidisciplinary team project. Ahmet proposed the idea, led the team as system architect, and assigned the roles. [U]

| Discipline | Role in the project |
| --- | --- |
| Management Information Systems (Ahmet Selahaddin Topbaş) | Team lead and system architect: problem framing, decision architecture, product decisions |
| Aquaculture engineering (graduate student) | Biological context; integration of the microplastic detection model the member had built earlier |
| Law | Regulatory research: because no official or scientific lower limit exists for microplastics, research the EU regulatory situation and position the product within it |
| Computer engineering | Installation and maintenance side of the product |

The team designed the AQUA-GRID logo together. [U] Other team members are not named in this record; names can be added with their agreement.

### B.4 Mentors and experts

- **Mentors.** The programme assigned two mentors. Their questions caused the move from closed systems to open-sea farming (B.2). [U]
- **Experts.** The team e-mailed 17 experts in Türkiye and Europe, each asked about the part of AQUA-GRID closest to their field (for example, how far an operator can trust decision support). The brief sent to them asked six questions: scientific validity of the causal links, what the system should refuse to infer, how hard limits should behave under uncertainty, minimum data standards, what evidence would show better decisions, and how to link farm choices to climate pathways without over-claiming. **No replies were received.** [U] [D: Expert Consultation Brief]
- **Farms.** Farms were contacted by e-mail; none agreed to share data. The team chose not to visit farms with an unfinished product before the final. [U]

---

## C. Investigation and approach

### C.1 How the thinking changed

The most important development in this project is not a feature. It is the change from *claiming results* to *stating limits honestly*.

| Early idea (August) | What replaced it (September → December) | Why |
| --- | --- | --- |
| AI-supported energy optimisation in closed facilities | A deterministic decision layer for open-sea farms; AI may only explain | The real production is at sea; the farmer needs to see and challenge every step |
| A 60-day synthetic simulation presented as proof that the logic works | No performance claims before validation | Synthetic results cannot show that a decision is better in reality |
| The team proposes its own microplastic safety threshold | Detection is recorded and reported; no threshold, no regulatory consequence | No official or scientific threshold exists; inventing one would be a claim without a source |
| A safe oxygen limit written into the system | Every limit must have a source and an approval before it affects a decision | *No source, no formula* |

[D: Blueprint v2 (August) compared with Presentation Blueprint v2.0 FINAL (September) and the Architecture Review (December)]

### C.2 Design principles

These principles come from the September documents and the researcher's December rulings, and the code enforces each of them. [D]

1. **Limits decide feasibility; scores decide preference.** Environment and Quality are limits (GREEN / AMBER / RED). Production and Economy are preferences (scores). No score or weight can bring back a RED option.
2. **AMBER is not a rejection.** An AMBER option stays possible but carries a visible caution, and the operator must acknowledge it before choosing it.
3. **Missing data is shown, not filled in.** If critical data is missing or invalid, the decision goes on HOLD. If a check cannot be made, the result says so (for example *GREEN · PARTIAL — carrying capacity not assessed*).
4. **No source, no formula. No formula, no score. No score, no decision effect.** Thresholds, capacities, coefficients and methods enter the system only with a source and through an approved governance change.
5. **Detection is not regulation.** A microplastic finding is a quality record, not a rejection.
6. **The human decides; the system records.** The system recommends; people approve, revise, reject or choose, always with a reason. Nothing is deleted or rewritten afterwards.

### C.3 From concept to working core

The September concept defined the decision loop: *data → observe → four modules → decision engine → recommendation → human decision → execute → actual outcome → measure and learn → Decision Library → next decision → reporting.* [D: process flow v4.0]

In December this concept was turned into two binding documents before any code was written: an architecture review that tags every requirement as confirmed, technical proposal or open, and a governance memo that records the researcher's rulings on questions such as how AMBER affects ranking, who may approve which change, and how an unranked decision is closed. [D] The MVP was then built against these documents with tests written alongside. The earlier ideathon demo (a presentation prototype) was not carried over; the core was written from scratch. [D: open requirement O-5]

---

## D. Development and findings

### D.1 Product architecture

| Layer | What it does | Where |
| --- | --- | --- |
| Data layer | Observations with value, unit, time, source, data status (measured / derived / estimated / proxy) and quality; corrections are new records, never edits | `packages/domain`, `apps/api` |
| Data gate | Six checks (missing, unit, range, timestamp, source quality, cross-variable); HOLD when a critical input fails | `packages/validation` |
| Modules | Production, Environment, Quality, Economy — each with a fixed output type | `packages/modules` |
| Decision engine | Versioned, deterministic rules (R0–R15): limits first, then preference, then recommend or stop | `packages/decision-engine` |
| Governance | Six roles, conditional approval matrix, versioned rule sets, PRODUCTION readiness check | `packages/governance` |
| Decision Library | Append-only storage of every decision and its full history, protected by database triggers and a SHA-256 hash chain | `database/migrations`, `apps/api` |
| Interfaces | REST API with OpenAPI, web panel, single-file offline panel, CSV/JSON/SQLite export, Decision Card PDF | `apps/api`, `apps/web` |

Details: [DATA_MODEL.md](technical/DATA_MODEL.md) · [API.md](technical/API.md) · [IMPLEMENTATION_STATUS.md](technical/IMPLEMENTATION_STATUS.md)

### D.2 The four decision areas

| Area | Operator's question | State in the software |
| --- | --- | --- |
| **Feeding** | Given the species and the water conditions, should we feed, and how much? | **Runs on DEMO and TEST rule sets.** The operator enters the options; the system checks limits, ranks where an approved method exists, and records the human decision. Biological rules (for example, feed less in very warm water) are not included because no sourced value has been approved. |
| **Microplastic / quality** | What did the laboratory sample show, and is it on record? | **Assessment only.** A laboratory sample is checked during production and the detection result is recorded and reported. In the concept, the team's detection model reads the microscope images. **That model is not integrated into this software:** results are entered by hand or sent through the API as already-finished detection records. There is no computer-vision component in the codebase. No threshold and no consequence, because none exists. A farm that already keeps this record is prepared if regulation arrives. [U] |
| **Value creation** | Sell the fish whole or filleted? | **Designed, not running.** The planned logic uses where microplastics were found (gills or organs) and how much, to suggest a simple choice. The biological effects in the example (a fasting period clearing the gills) are not sourced and are not claimed. [U] |
| **Marine capacity (N/P)** | Is the farm adding nutrient pressure beyond what the site can carry? | **Designed, not running.** Needs a sourced nitrogen/phosphorus method and a verified carrying capacity. The system never invents either. |

Priority, in the researcher's words: no module is traded against another. For climate value, capacity and microplastics weigh most; for building order, feeding and microplastics came first because they could be built simply or already had a prototype. [U]

### D.3 The Decision Library: the farm's memory

The Decision Library is the part of AQUA-GRID the researcher considers most original. [U]

**What it is.** Every decision is kept with everything that shaped it: the inputs and their data status, the options, the engine's result and the rules that fired, the human decision and its reason, any revision, what was actually done, the outcome, and learning notes. Inside the application, database triggers refuse any change or deletion of these records, and each audit event carries a SHA-256 hash that includes the previous one. Anyone can re-check this chain, so a change to a stored event is detected. The chain is an integrity check, not an absolute guarantee: someone with direct access to the database file could rewrite the whole chain consistently. Stronger assurance would need an outside anchor (for example, publishing the latest hash with a third party), which is not built. [D]

**Why it matters — experience capital.** Every farm has knowledge built up over years, mostly in its operators' heads. AQUA-GRID enters a farm in a default mode. Each approval, rejection or revision by an operator, and each piece of feedback from a manager, is stored. Over time the system can become specific to that farm, because farms in Mersin, İzmir and Muğla differ in water, climate and even species. The goal is recommendations that need fewer revisions. [U]

**What exists and what does not.**
- Exists: the full record a future learning layer would need (situation → recommendation → human correction → outcome), stored reliably. Farm-specific rule sets that change only through approved, versioned governance changes. [D]
- Does not exist: any automatic learning. There is no machine-learning component in the system today. [D]

**Learning principle (decided by the researcher).** [U]
1. Learning may only influence preferences and ranking. It may never move an environmental or quality limit. RED cannot become GREEN through learning.
2. Anything learned enters as a proposal and becomes active only through an approved rule change. The system never changes itself silently.

**Success measure.** The monthly share of decisions that operators had to revise, per farm. A falling share would show that the system is learning the farm. This indicator is designed, not yet in the panel. [U]

**What the manager sees.** Every Decision Card is open to the manager: which decision was made, under which conditions, by whom and why. The cards also show the rhythm of operations — if three decisions are expected on a normal day and two arrive, a visit may have been missed. [U] The record carries one caution about this: if cards become an individual performance score, operators may create cards without real visits or stop revising honestly, which would distort both the manager's view and the data the system learns from. **A missing card is a question to ask, not a penalty. A revision is not a mistake; it is how the system learns.** A card also proves that a decision was made, not that the boat went out.

### D.4 Outputs from the Decision Library

Four outputs, in three priority steps. All are fed by the Decision Library. [U] [D: Presentation Blueprint v2.0, section 5]

| Priority | Output | For whom | State |
| --- | --- | --- | --- |
| 1 | **Farm Performance report** (internal) | Managers: a monthly "how did this month go" summary from the Library | **Exists** as a monthly report computed from records, with categories kept separate and no combined score. Sales volume and revenue are designed but not modelled. |
| 1 | **Accountability report** (external) | Buyers and assessing bodies at the point of sale: the same report, shaped to show the farm's practice under stated conditions | **Designed.** Good foundation: the application refuses edits to past records and the hash chain lets an external reader check the records behind a report for changes (an integrity check, not an absolute guarantee). |
| 2 | **Academic data** | Researchers: an anonymised field dataset. The idea came from the team's own experience — data was hard to obtain while building the project. | **Designed.** The export package that exists today is something different: a complete, raw, non-anonymised copy of one farm's records, meant for the farm itself or a reviewer it chooses. Anonymised sharing with outside parties needs a separate layer (anonymisation, aggregation, consent records) that is not built. |
| 3 | **Coastal Intelligence** | Decision-makers responsible for coasts and seas: the state of a coastal area from the shared data of clustered farms | **Long-term vision.** Needs many farms in one area. One farm only describes its own site. |

**Data rules for all outputs.** [U]
- The farm owns its data. A farm's internal data never leaves it in raw form, for any audience.
- Each output carries only what its purpose needs, processed in a suitable way.
- **Small-cluster rule:** regional figures are published only when an area has at least a minimum number of farms, so that no single farm can be recognised. The number is left open until a sourced value exists.

### D.5 Capability and validation matrix

The columns are separate questions and must not be read as one. [D: source code and test suite, checked on 20 December 2026 from a clean install]

| Capability | Implemented | Automatically tested | Supported by scientific sources | Reviewed by experts | Tested with field data | Ready for operational use |
| --- | --- | --- | --- | --- | --- | --- |
| Data gate (6 checks) and HOLD | Yes | Yes | Principle only | No | No | No |
| Decision engine (limits before preferences; RED never feasible) | Yes | Yes (incl. property-based test) | Principle only | No | No | No |
| Human decision flow (approve, revise, reject, choose, close, execute, outcome, learning note, external action) | Yes | Yes (API + browser) | — | No | No | No |
| Governance (6 roles, approval matrix, versioned rule sets) | Yes | Yes | — | No | No | No |
| Decision Library and hash-chained audit trail (integrity check) | Yes | Yes (incl. tamper detection) | — | No | No | No |
| REST API and OpenAPI document | Yes | Yes (route coverage) | — | No | No | No |
| Web panel and single-file offline panel | Yes | Yes (browser tests, both versions) | — | No | No | No |
| Data export and Decision Card PDF | Yes | Yes | — | No | No | No |
| Feeding decision type | DEMO/TEST only | Yes | No (synthetic cut-offs and scores) | No | No | No |
| Microplastic / quality assessment | Assessment only; detection results entered by hand or API | Yes | Context only (E-17…E-20 in the September register) | No | No | No |
| Computer-vision microplastic detection | **No** (the team's model is external and not integrated) | — | — | No | No | No |
| Value creation | Designed | — | No | No | No | No |
| N/P pressure and marine capacity | Interface only | Yes (always UNAVAILABLE) | No | No | No | No |
| Learning from the Library | Designed | — | — | No | No | No |
| Accountability, academic data, Coastal Intelligence outputs | Designed | — | — | No | No | No |
| Authentication | Demo user header only | — | — | — | — | No |

**Verification evidence** [D]: 119 unit and integration tests and 9 browser tests pass, against both the server version and the single-file panel under a strict content-security policy. A clean build from source produces a panel identical to the published one. See [TEST_REPORT.md](technical/TEST_REPORT.md).

### D.6 What the build showed

1. **"Best decision with missing data" can be engineered.** The ideathon promise became concrete mechanisms: HOLD, PARTIAL results, data-status labels, and required acknowledgements when an estimated value is used.
2. **The open questions are scientific, not technical.** The engine, governance and memory are ready; what blocks real use is sourced values — feeding rules, environmental limits, carrying capacity, a nitrogen/phosphorus method. The software lists each one as an open requirement instead of hiding it ([OPEN_REQUIREMENTS.md](technical/OPEN_REQUIREMENTS.md)).
3. **Governance must be decided, not assumed.** Questions such as "can AMBER lower a ranking?" or "who approves an estimated input?" had no default answer. Writing them down as rulings before coding kept the system consistent.

---

## E. Reflection and future directions

### E.1 Limits

- **No validated scientific method** for feeding, environmental limits, carrying capacity or N/P pressure. All current values are synthetic.
- **No field data.** No farm has used the system.
- **The price of being hardware-independent.** AQUA-GRID does not sell its own devices. Sensors, cameras and pumps from different makers may not speak the same language, and an old device may be of no use. Large aquaculture technology companies have their own device ecosystems; AQUA-GRID does not, and that is a real risk. [U] The core reduces it — data can be entered by hand, by CSV, through the API or through the detection adapter, and every value keeps its source and status, so the system works even when no device connects. Direct device protocols are not built.
- **Operational gaps:** no real authentication and no alert notifications to managers' phones (the panel opens on phones, but nothing is pushed).
- **Integrity, not proof:** the hash chain detects changes but is not anchored outside the system.

### E.2 Risks named in advance

| Risk | Safeguard in the design |
| --- | --- |
| The system learns operators' bad habits (for example, overfeeding becomes "normal") | Learning cannot touch limits; learned changes need approval (D.3) |
| Decision Cards turn into surveillance | Cards are framed as operational rhythm, not individual scoring (D.3) |
| Anonymous regional data identifies a single farm | Small-cluster rule (D.4) |
| A report shown to buyers invites polishing the record | The application refuses edits; the hash chain makes changes detectable (D.3, D.4). An outside anchor would be needed for stronger assurance. |

### E.3 Next steps

1. **Sourced values first.** A literature-based set of candidate feeding values for gilthead seabream, entered as *literature candidates*, never as validated values, and only through governance.
2. **Academic backing.** Working with a university group to review the methods and values.
3. **A pilot on one farm**, once the scientific and commercial basis has been shown on a small scale. [U]
4. **Data-sharing layer (v0.4).** Anonymised export profiles, consent records and aggregation, built and tested as a separate step.

### E.4 Connection to other TOPBASCH work

TOPBASCH carries what each project teaches into the next. From AQUA-GRID, the Decision Library and the Decision Card — a decision kept together with its context, the human choice and the outcome — is the pattern most likely to be reused. The project also gave practical experience in decision-support architecture and in aquaculture and climate terminology. [U]

---

## F. Supporting materials and evidence

### F.1 In this repository

| File | Content |
| --- | --- |
| [README](../README.md) | What AQUA-GRID is, where to start |
| [technical/INSTALL.md](technical/INSTALL.md) | Running, testing and exporting |
| [index.html](index.html) | The single-file panel (open it in any browser) |
| [IMPLEMENTATION_STATUS.md](technical/IMPLEMENTATION_STATUS.md) | Capability-by-capability status, Decision Card checklist |
| [OPEN_REQUIREMENTS.md](technical/OPEN_REQUIREMENTS.md) | What blocks real-farm use, and what would unblock it |
| [DATA_MODEL.md](technical/DATA_MODEL.md) · [API.md](technical/API.md) · [openapi.json](technical/openapi.json) | Data model and API |
| [TEST_REPORT.md](technical/TEST_REPORT.md) | Test results |
| [ADR-001-TECHNOLOGY-STACK.md](technical/ADR-001-TECHNOLOGY-STACK.md) | Technology choices |
| [AI_USE.md](../AI_USE.md) | How AI tools were used, and who did what |

### F.2 External evidence (final ideathon evidence register)

These sources supported the ideathon presentation. They support the problem framing and context, not any value inside the software. DOIs were checked against Crossref on 20 December 2026 unless noted.

| Code | Source | Supports |
| --- | --- | --- |
| E-01 | European Commission, Decision (EU) 2017/848 (Marine Strategy Framework Directive criteria) | N/P and eutrophication assessment context |
| E-02 | T.C. Tarım ve Orman Bakanlığı / TEPGE, *Su Ürünleri Ürün Raporu 2024* | Turkish aquaculture production context |
| E-03 | EUMOFA, *European Seabass species profile* (2024) | Türkiye's 98% share of EU extra-EU fresh seabass imports |
| E-04 | European Commission, COM(2025) 3 final — MSFD programmes of measures | Monitoring and measures context |
| E-05 | European Commission, SWD(2025) 1 final | Technical basis of E-04 |
| E-06 | Kallitsis et al. (2020), *Environmental Life Cycle Assessment of Mediterranean Sea Bass and Sea Bream*, Sustainability. doi:10.3390/su12229617 | Feed as an environmental hotspot |
| E-07 | Zoli et al. (2023), *Life cycle assessment of seabass and seabream production in the Mediterranean area: a critical review*, Aquaculture. doi:10.1016/j.aquaculture.2023.739580 | FCR and feed efficiency drive environmental performance |
| E-21 | Kruk, Bush & Phillips (2024), *Federating 'Aquaculture 4.0' for data-driven social and environmental sustainability*, Marine Policy. doi:10.1016/j.marpol.2024.106355 | Fragmented aquaculture data ecosystem |
| E-22 | Murray O'Connor & Cooper (2024), *Coastal and Marine Management – Navigating islands of data*, Marine Policy. doi:10.1016/j.marpol.2024.106279 | Coastal data fragmentation |
| E-23 | Haberle et al. (2024), *Effects of climate change on gilthead seabream aquaculture in the Mediterranean*, Aquaculture. doi:10.1016/j.aquaculture.2023.740052 | Temperature, FCR and time-to-market |
| E-27 | EUMOFA, *The EU Fish Market — 2025 Edition*. doi:10.2771/1531521 (not checked: registry not reachable from the preparation environment) | Market intelligence context |
| E-28 | European Commission, COM(2021) 236 final — Strategic guidelines for EU aquaculture 2021–2030 | Sustainability and competitiveness framework |
| E-29 | AKVA, *AKVAconnect Feeding* user manual | Existing feeding-technology ecosystem |
| — | Eurofish Magazine 6/2021, Türkiye country profile (citing Özden et al.) | Sea cages as the main production system for Turkish seabass and seabream (added for this record) |
| D-01 | Team microplastics detection model on Roboflow Universe | Prototype evidence for the detection input; not a standard |

### F.3 Project documents (not published)

The ideathon-period documents are the team's internal material and are summarised here rather than published: Project Blueprint v2 (August), official project canvas (August), Pivot Brief v1.0 (7 Sep), Presentation Material Blueprint v1.2 and v2.0 FINAL (10 and 12 Sep), Process Flow v4.0, architecture guide for the team, Expert Consultation Brief, final evidence register, final presentation (Mersin, 23 Sep). The December architecture review (v0.3.3) and governance decision memo (v0.4) are the binding baselines of the software and are summarised in [IMPLEMENTATION_STATUS.md](technical/IMPLEMENTATION_STATUS.md).

### F.4 Acknowledgements

Thanks to the FourLeaf team, to the two mentors assigned by the EU Climate Ideathon 2026, and to the programme organisers.
