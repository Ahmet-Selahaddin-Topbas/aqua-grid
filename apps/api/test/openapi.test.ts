/** The OpenAPI document must describe every registered route, and its bodies come from the validating Zod schemas. */
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.ts';
import { openApiDocument } from '../src/openapi.ts';

describe('OpenAPI', () => {
  it('describes every registered route and nothing else', async () => {
    const { app, routes } = await buildApp({ dbPath: ':memory:' });
    await app.ready();
    const doc = openApiDocument();
    const documented = Object.entries(doc.paths).flatMap(([p, ops]) => Object.keys(ops).map((m) => `${m} ${p.replace(/\{id\}/g, ':id')}`)).sort();
    const registered = [...new Set(routes.filter((r) => r.url.startsWith('/api/')).map((r) => `${r.method} ${r.url}`))].sort();
    expect(documented).toEqual(registered);
    const res = await app.inject({ method: 'GET', url: '/api/openapi.json' });
    expect(res.json().openapi).toBe('3.1.0');
  });

  it('request bodies are the Zod contracts (e.g. ESTIMATED capacity is not representable)', () => {
    const doc = openApiDocument();
    const ops = doc.paths['/api/rule-changes'] as Record<string, { requestBody: { content: Record<string, { schema: unknown }> } }>;
    const body = ops['post']?.requestBody.content['application/json']?.schema;
    const json = JSON.stringify(body);
    expect(json).toContain('SET_CAPACITY');
    expect(json).toContain('"enum":["MEASURED","DERIVED"]');
  });
});
