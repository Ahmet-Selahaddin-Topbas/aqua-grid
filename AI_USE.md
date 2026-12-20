# AI use in AQUA-GRID

AQUA-GRID was built with substantial help from AI tools. This page says plainly what they did and what people did.

## Who did what

**Ahmet Selahaddin Topbaş (researcher, project lead)**
- Proposed the idea, led the ideathon team, and assigned the team roles.
- Made the problem and product decisions: the move from closed facilities to open-sea farms (with the team, after mentor feedback), the four decision areas, the Decision Library concept and its outputs, the scope limits (*no source, no formula*; no invented thresholds or capacities).
- Ruled in writing on every open governance question before the software was built (rulings TR-14 to TR-19 in the governance decision memo).
- Approved the panel design. The researcher directed the architecture and implementation, reviewed the system behaviour, test results and release outputs, and approved each release. However, he did not independently inspect every line of AI-generated source code or every line of the technical documentation.

**The FourLeaf team (EU Climate Ideathon 2026)**
- Shaped the concept, the project canvas and the presentation together.
- A team member built the microplastic detection model (Roboflow) independently, before and outside this codebase.

**AI tools**
- **Claude (Anthropic)** wrote the software in this repository — all source code, tests and technical documents — under the researcher's direction, and drafted the architecture review, the governance memo options and this project record for his decisions and edits. It was also used for research support and document production during the ideathon.
- **ChatGPT (OpenAI)** was used in parallel during the ideathon presentation work; the researcher compared and reconciled the outputs of the two tools.
- **Gamma** was used as a presentation-production tool during the ideathon.

## What AI did not do

- AI did not choose the problem, the domain or the product direction.
- No value inside the software comes from an AI model. Every threshold and score in the DEMO data is labelled synthetic; real values must come from sources through the governance process.
- The running system contains no AI or machine-learning component. Explanations on the Decision Card are generated from the engine's own trace by fixed templates; an optional language-model explanation layer is not implemented.

## Why this is disclosed

A reader should be able to tell the researcher's contribution — the question, the decisions and the judgement — from the production work done with AI help. Both are part of this project.
