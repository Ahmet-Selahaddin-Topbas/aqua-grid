/**
 * Fastify application factory. It registers the framework-neutral route table (routes.ts): Zod parses input, the
 * acting user comes from the x-user-id header (local demo accounts; no external identity provider), and services
 * do the work. The standalone browser panel dispatches the very same table.
 */
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import { Db, migrate, quietSqliteWarning } from './db/database.ts';
import { Repo, seedRegistry, type Clock } from './db/repo.ts';
import { buildRoutes, buildServices, errorResponse, resolveActor } from './routes.ts';

export interface AppOptions {
  dbPath: string;
  clock?: Clock;
  logger?: boolean | { level: string };
  /** Run migrations + registry seed on start (default true). */
  migrate?: boolean;
}

export interface AppContext {
  app: FastifyInstance;
  repo: Repo;
  db: Db;
  routes: { method: string; url: string }[];
}

export async function buildApp(opts: AppOptions): Promise<AppContext> {
  quietSqliteWarning();
  const db = new Db(opts.dbPath);
  if (opts.migrate !== false) migrate(db);
  const repo = new Repo(db, opts.clock);
  seedRegistry(repo);
  const services = buildServices(repo);

  const app = Fastify({ logger: opts.logger ?? false });
  const routes: { method: string; url: string }[] = [];
  app.addHook('onRoute', (r) => {
    for (const m of [r.method].flat()) if (m === 'GET' || m === 'POST') routes.push({ method: m.toLowerCase(), url: r.url });
  });
  await app.register(cors, { origin: true });

  app.setErrorHandler((err: unknown, _req: FastifyRequest, reply: FastifyReply) => {
    const r = errorResponse(err);
    if (r.internal) app.log.error(err);
    return reply.status(r.status).send(r.body);
  });

  for (const route of buildRoutes(services, { llmExplanationEnabled: process.env.AQUA_GRID_LLM_EXPLANATION_ENABLED === 'true' })) {
    app.route({
      method: route.method.toUpperCase() as 'GET' | 'POST',
      url: route.path,
      handler: async (req, reply) => {
        const actorId = route.method === 'get' ? null : resolveActor(repo, req.headers['x-user-id']);
        const body = route.handler({
          params: (req.params ?? {}) as Record<string, string>,
          query: (req.query ?? {}) as Record<string, string | undefined>,
          body: req.body,
          actorId,
        });
        return reply.status(route.created ? 201 : 200).send(body);
      },
    });
  }

  app.addHook('onClose', async () => db.close());
  return { app, repo, db, routes };
}
