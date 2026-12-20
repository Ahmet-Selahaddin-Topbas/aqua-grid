import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ApiError } from './api.ts';

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const latest = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps);
  const reload = useCallback(() => {
    // Only the newest request may update state: a slow answer to an older one (e.g. a previous cage) is dropped.
    const ticket = ++latest.current;
    setLoading(true);
    run()
      .then((d) => {
        if (ticket !== latest.current) return;
        setData(d);
        setError(null);
      })
      .catch((e: Error) => {
        if (ticket === latest.current) setError(e);
      })
      .finally(() => {
        if (ticket === latest.current) setLoading(false);
      });
  }, [run]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { data, error, loading, reload, setData };
}

/**
 * Routing. The REST build routes on the URL hash (#/page/arg?x=1), so views can be bookmarked. The standalone build
 * keeps the route in memory: its host page only passes plain #name hashes, so #/paths would not survive there.
 */
const MEMORY_ROUTER = import.meta.env.VITE_STANDALONE === '1';
// A #/path given when the page opens (local file, tests) is honoured once; after that the route lives in memory.
let memoryPath = MEMORY_ROUTER && window.location.hash.startsWith('#/') ? window.location.hash.slice(2) : 'overview';
const routeListeners = new Set<() => void>();

function rawPath(): string {
  return MEMORY_ROUTER ? memoryPath : window.location.hash.replace(/^#\/?/, '') || 'overview';
}

function parseRoute(raw: string) {
  const [path = 'overview', qs = ''] = raw.split('?');
  const [page = 'overview', arg = null] = path.split('/');
  return { page: page || 'overview', arg, query: Object.fromEntries(new URLSearchParams(qs)) as Record<string, string> };
}

export function useRoute() {
  const [route, setRoute] = useState(() => parseRoute(rawPath()));
  useEffect(() => {
    const on = () => setRoute(parseRoute(rawPath()));
    if (MEMORY_ROUTER) {
      routeListeners.add(on);
      // In-page links keep their #/… hrefs; intercept them in the capture phase so a row's stopPropagation cannot hide them.
      const click = (e: MouseEvent) => {
        const a = (e.target as Element | null)?.closest?.('a[href^="#/"]');
        if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey) return;
        e.preventDefault();
        go((a.getAttribute('href') ?? '#/overview').slice(2));
      };
      const hash = () => {
        if (window.location.hash.startsWith('#/')) go(window.location.hash.slice(2));
      };
      document.addEventListener('click', click, true);
      window.addEventListener('hashchange', hash);
      return () => {
        routeListeners.delete(on);
        document.removeEventListener('click', click, true);
        window.removeEventListener('hashchange', hash);
      };
    }
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function go(path: string) {
  if (MEMORY_ROUTER) {
    memoryPath = path;
    routeListeners.forEach((l) => l());
    window.scrollTo({ top: 0 });
    return;
  }
  window.location.hash = `#/${path}`;
}

type Tone = 'green' | 'amber' | 'red' | 'blue' | 'grey' | 'demo' | 'teal';

const TONE: Record<string, Tone> = {
  GREEN: 'green', AMBER: 'amber', RED: 'red',
  RECOMMEND: 'green', RECOMMENDED: 'green', APPROVED: 'green', REVISED: 'green', ACTIVE: 'green', REQUIRED_COMPLETED: 'green', EXECUTED: 'green', OUTCOME_RECORDED: 'green',
  MEASURED: 'grey', DERIVED: 'blue', ESTIMATED: 'amber', PROXY: 'amber',
  HOLD: 'amber', REQUIRED_MISSING: 'amber', VALIDATED: 'blue', REQUESTED: 'grey', MISSING: 'amber',
  FEASIBLE_UNRANKED: 'blue', CHOSEN_WITHOUT_RANKING: 'blue', ASSESSMENT_ONLY: 'blue', ASSESSMENT_RECORDED: 'blue', INFORMATIONAL: 'blue',
  NO_FEASIBLE_OPTION: 'red', REJECTED: 'red', REFUSED: 'red', REQUIRED_REFUSED: 'red', INVALID: 'red',
  SUSPECT: 'amber', VALID: 'green', UNCHECKED: 'grey',
  SYNTHETIC: 'demo', DEMO: 'demo', TEST: 'demo',
};

export function toneOf(value: string): Tone {
  return TONE[value] ?? 'grey';
}

export function Chip({ value, tone, title, large }: { value: string | null | undefined; tone?: Tone; title?: string; large?: boolean }) {
  if (!value) return <span className="chip grey">—</span>;
  return (
    <span className={`chip ${tone ?? toneOf(value)}${large ? ' lg' : ''}`} title={title}>
      {value.replaceAll('_', ' ')}
    </span>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  const e = error as Error;
  const details = error instanceof ApiError ? error.details : null;
  return (
    <div className="error" role="alert">
      <strong>{error instanceof ApiError ? error.code.replaceAll('_', ' ') : 'Error'}:</strong> {e.message}
      {Array.isArray(details) && details.length > 0 && (
        <ul>
          {details.map((d, i) => (
            <li key={i}>{typeof d === 'string' ? d : JSON.stringify(d)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Loading({ loading }: { loading: boolean }) {
  return loading ? <p className="muted small">Loading…</p> : null;
}

export function fmt(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export function ago(hours: number | null | undefined): string {
  if (hours === null || hours === undefined) return '—';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min ago`;
  if (hours < 48) return `${Math.round(hours)} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}

export function hoursSince(iso: string): number {
  return (Date.now() - Date.parse(iso)) / 3_600_000;
}

export function PageHeader({ crumbs, title, actions, children }: { crumbs: ReactNode; title: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-header">
      <div className="stack-sm" style={{ flex: '1 1 420px', minWidth: 0 }}>
        <div className="crumbs">{crumbs}</div>
        <h1>{title}</h1>
        {children}
      </div>
      {actions && <div className="hstack">{actions}</div>}
    </header>
  );
}

const ICONS: Record<string, ReactNode> = {
  overview: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </>
  ),
  data: <path d="M4 19V5M4 19h16M8 15l4-5 3 3 5-6" />,
  workspace: <path d="M12 5v14M5 12h14" />,
  library: (
    <>
      <path d="M5 4h11l3 3v13H5z" />
      <path d="M9 11h6M9 15h6" />
    </>
  ),
  governance: <path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z" />,
  report: <path d="M6 20V10M12 20V4M18 20v-7" />,
  audit: <path d="M9 7h11M9 12h11M9 17h11M4 7h.01M4 12h.01M4 17h.01" />,
};

export function Icon({ name }: { name: string }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}


export function title(s: string): string {
  return s.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

export function hasRole(user: { roles: { role: string; farmId: string }[] } | null, farmId: string, role: string): boolean {
  return Boolean(user?.roles.some((r) => r.farmId === farmId && r.role === role));
}

export function parseParams(s: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of s.split(',').map((x) => x.trim()).filter(Boolean)) {
    const [k, v] = part.split('=').map((x) => x.trim());
    if (!k || v === undefined || v === '' || Number.isNaN(Number(v))) throw new Error(`Cannot read "${part}". Use name=value, separated by commas.`);
    out[k] = Number(v);
  }
  return out;
}
