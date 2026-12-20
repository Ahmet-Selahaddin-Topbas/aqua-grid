/**
 * UI tests: the Decision Card renders real API output (built in-process from the synthetic DEMO seed),
 * shows the mandatory labels, and never shows a recommendation when there is none.
 * Runs in the node environment (the API uses node:sqlite) with a jsdom window installed manually.
 */
import { JSDOM } from 'jsdom';
import { afterEach, describe, expect, it } from 'vitest';
import type { DecisionCard } from '../src/api.ts';
import { buildApp } from '../../api/src/app.ts';
import { seedDemo, DEMO } from '../../api/src/seed/demo.ts';
import { DecisionService } from '../../api/src/services/decisions.ts';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node });
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { cleanup, render, screen } = await import('@testing-library/react');
const { CardView } = await import('../src/pages/Card.tsx');
const { Chip } = await import('../src/ui.tsx');

afterEach(cleanup);

async function cards() {
  const { repo } = await buildApp({ dbPath: ':memory:' });
  seedDemo(repo, { withHistory: false });
  const svc = new DecisionService(repo);
  const opts = [
    { label: 'Ration 1 (large)', parameters: { ration_kg_per_day: 1150, demo_production_score: 90 } },
    { label: 'Ration 2 (medium)', parameters: { ration_kg_per_day: 950, demo_production_score: 80 } },
  ];
  const rec = svc.start({ farmId: DEMO.farmId, cageId: DEMO.cages.A, decisionType: 'FEEDING', options: opts }, DEMO.users.operator);
  const hold = svc.start({ farmId: DEMO.farmId, cageId: DEMO.cages.B, decisionType: 'FEEDING', options: opts }, DEMO.users.operator);
  const unr = svc.start(
    { farmId: DEMO.farmId, cageId: DEMO.cages.D, decisionType: 'FEEDING', options: [{ label: 'X', parameters: { ration_kg_per_day: 800 } }, { label: 'Y', parameters: { ration_kg_per_day: 700 } }] },
    DEMO.users.operator,
  );
  svc.choose(unr, { optionId: (svc.card(unr).options[0] as { id: string }).id, reason: 'operator choice', cautionAcknowledged: false, uncertaintyAcknowledged: true }, DEMO.users.operator);
  const json = (id: string) => JSON.parse(JSON.stringify(svc.card(id))) as DecisionCard;
  return { rec: json(rec), hold: json(hold), unr: json(unr) };
}

describe('Decision Card UI (approved panel design)', () => {
  it('shows the recommendation, the synthetic-method label, PARTIAL completeness and an approve control gated by acknowledgements', async () => {
    const { rec } = await cards();
    render(<CardView card={rec} onChange={() => undefined} canAct canNote actorName="Demo Operator" />);
    expect(screen.getByText('System recommendation')).toBeTruthy();
    expect(screen.getAllByText('SYNTHETIC DEMO SCORING METHOD — NOT SCIENTIFICALLY VALIDATED — NOT APPROVED FOR PRODUCTION').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/PARTIAL — Carrying capacity \(Headroom\) not assessed/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/GREEN · COMPLETE/)).toBeNull();
    const approve = screen.getByRole('button', { name: 'Tick the acknowledgements to approve' }) as HTMLButtonElement;
    expect(approve.disabled).toBe(true);
    expect(screen.getByText(/I acknowledge the AMBER caution/)).toBeTruthy();
    expect(screen.getByText(/ESTIMATED biomass influences this decision/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Revise' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Reject' })).toBeTruthy();
    expect(screen.getAllByText('SYNTHETIC').length).toBeGreaterThan(0);
  });

  it('HOLD shows no recommendation, only the actions valid for HOLD, and a branch-aware lifecycle', async () => {
    const { hold } = await cards();
    render(<CardView card={hold} onChange={() => undefined} canAct canNote actorName="Demo Operator" />);
    expect(screen.queryByText('System recommendation')).toBeNull();
    expect(screen.getByText('HOLD — insufficient data, nothing evaluated')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Approve/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Re-run' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Record an action taken outside AQUA-GRID' })).toBeTruthy();
    expect(screen.getByText(/end of this record/)).toBeTruthy();
  });

  it('a non-operator sees no decision controls', async () => {
    const { rec } = await cards();
    render(<CardView card={rec} onChange={() => undefined} canAct={false} canNote actorName="Demo Reviewer" />);
    expect(screen.getByText(/Demo Reviewer cannot act on this decision/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Approve/ })).toBeNull();
  });

  it('a choice without ranking carries the mandatory label', async () => {
    const { unr } = await cards();
    render(<CardView card={unr} />);
    expect(screen.getAllByText('CHOSEN WITHOUT RANKING — NOT RECOMMENDED BY AQUA-GRID.').length).toBeGreaterThan(0);
  });

  it('Chip renders an em dash for missing values', () => {
    render(<Chip value={null} />);
    expect(screen.getByText('—')).toBeTruthy();
  });
});
