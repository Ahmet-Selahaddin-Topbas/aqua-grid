import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { seedDemo, DEMO } from '../src/seed/demo.ts';

export { DEMO };

/** Fixed mid-month test clock that advances 1 ms per call, so runs are reproducible on any date. */
export const TEST_START = Date.parse('2026-06-15T12:00:00Z');
export function testClock() {
  let t = TEST_START;
  return () => new Date((t += 1));
}

export async function demoApp(opts: { withHistory?: boolean } = {}) {
  const ctx = await buildApp({ dbPath: ':memory:', clock: testClock() });
  seedDemo(ctx.repo, { withHistory: opts.withHistory ?? false });
  return ctx;
}

export function client(app: FastifyInstance) {
  const call = async (method: 'GET' | 'POST', url: string, user?: string, body?: unknown) => {
    const res = await app.inject({
      method,
      url,
      headers: user ? { 'x-user-id': user } : {},
      ...(body !== undefined ? { payload: body as Record<string, unknown> } : {}),
    });
    return { status: res.statusCode, body: res.json() as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  return {
    get: (url: string, user?: string) => call('GET', url, user),
    post: (url: string, user: string | undefined, body: unknown = {}) => call('POST', url, user, body),
  };
}

export const THREE_OPTIONS = [
  { label: 'Ration 1 (large)', parameters: { ration_kg_per_day: 1150, demo_production_score: 90 } },
  { label: 'Ration 2 (medium)', parameters: { ration_kg_per_day: 950, demo_production_score: 80 } },
  { label: 'Ration 3 (small)', parameters: { ration_kg_per_day: 700, demo_production_score: 55 } },
];
