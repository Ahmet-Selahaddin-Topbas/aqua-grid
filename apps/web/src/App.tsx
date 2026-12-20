import { useState } from 'react';
import { api, getUser, setUser, STANDALONE, type Farm, type User } from './api.ts';
import { ErrorBox, Icon, useAsync, useRoute } from './ui.tsx';
import logoUrl from './assets/aqua-grid-logo.png';
import { OverviewPage } from './pages/Overview.tsx';
import { DataPage } from './pages/Data.tsx';
import { WorkspacePage } from './pages/Workspace.tsx';
import { CardPage } from './pages/Card.tsx';
import { LibraryPage } from './pages/Library.tsx';
import { GovernancePage } from './pages/Governance.tsx';
import { ReportPage } from './pages/Report.tsx';
import { AuditPage } from './pages/Audit.tsx';

const NAV: [string, string, string][] = [
  ['overview', 'Overview', 'overview'],
  ['data', 'Data & Validation', 'data'],
  ['workspace', 'Decision Workspace', 'workspace'],
  ['library', 'Decision Library', 'library'],
  ['governance', 'Governance', 'governance'],
  ['report', 'Farm Performance', 'report'],
  ['audit', 'Audit trail', 'audit'],
];

export interface PageProps {
  farm: Farm;
  user: User | null;
  users: User[];
  env: string;
  query: Record<string, string>;
}

interface FarmDetail {
  ruleSets: { line: string; version: number; label: string }[];
}

/** Standalone build only: where the data lives, and a two-step reset (the page frame blocks confirm()). */
function LocalDataBox() {
  const [step, setStep] = useState<'idle' | 'confirm' | 'busy'>('idle');
  const [info, setInfo] = useState<string | null>(null);
  const reset = async () => {
    setStep('busy');
    const { resetDemo, storage } = await import('./standalone/server.ts');
    await resetDemo();
    setInfo(storage.persisted ? 'Fresh DEMO data loaded.' : 'Fresh DEMO data loaded (this browser cannot keep it).');
    setStep('idle');
    window.location.reload();
  };
  return (
    <div className="actor" style={{ marginTop: 0, borderTop: 0, paddingTop: 0 }}>
      <span className="roles">Runs entirely in this browser. Your changes are kept in this browser only.</span>
      {step === 'confirm' ? (
        <span className="hstack" style={{ gap: 6 }}>
          <button type="button" className="btn sm danger" onClick={reset}>
            Confirm reset
          </button>
          <button type="button" className="btn sm ghost" onClick={() => setStep('idle')}>
            Cancel
          </button>
        </span>
      ) : (
        <button type="button" className="btn sm ghost" disabled={step === 'busy'} onClick={() => setStep('confirm')}>
          {step === 'busy' ? 'Resetting…' : 'Reset demo data'}
        </button>
      )}
      {info && <span className="roles">{info}</span>}
    </div>
  );
}

/** Two letters for the acting-user badge: first letters of the last two name parts ("Demo Operator" → "DO"). */
function initials(name: string | undefined): string {
  if (!name) return '?';
  const parts = name.split(/\s+/).filter(Boolean);
  return parts.slice(-2).map((p) => p[0]!.toUpperCase()).join('');
}

export function App() {
  const route = useRoute();
  const farms = useAsync(() => api.get<Farm[]>('/api/farms'), []);
  const users = useAsync(() => api.get<User[]>('/api/users'), []);
  const [farmId, setFarmId] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(getUser());

  const farm = farms.data?.find((f) => f.id === farmId) ?? farms.data?.[0] ?? null;
  const detail = useAsync(() => (farm ? api.get<FarmDetail>(`/api/farms/${farm.id}`) : Promise.resolve(null)), [farm?.id]);
  // Standalone panel: on a first visit, act as the Demo Operator so the decision flow can be tried at once.
  const effectiveUserId = userId ?? (STANDALONE && users.data?.some((u) => u.id === 'U-DEMO-OPERATOR') ? 'U-DEMO-OPERATOR' : null);
  if (effectiveUserId && effectiveUserId !== userId && STANDALONE) setUser(effectiveUserId);
  const user = users.data?.find((u) => u.id === effectiveUserId) ?? null;
  const line = detail.data?.ruleSets.filter((r) => r.line === farm?.defaultRuleSetLine).sort((a, b) => b.version - a.version)[0];
  const env = line?.label ?? '—';
  const roles = [...new Set(user?.roles.filter((r) => r.farmId === farm?.id).map((r) => r.role) ?? [])];

  const chooseUser = (id: string) => {
    setUser(id || null);
    setUserId(id || null);
  };
  const active = route.page === 'decision' ? 'library' : route.page;
  const props: PageProps | null = farm ? { farm, user, users: users.data ?? [], env, query: route.query } : null;

  return (
    <div className="shell">
      <nav aria-label="Main" className="sidebar">
        <div className="brand">
          <div className="brand-plate">
            <img src={logoUrl} alt="AQUA-GRID" width={240} height={98} />
          </div>
          <div className="brand-sub">Decision support</div>
        </div>
        {farm && (
          <div className="farm-box">
            <span className="label">Farm</span>
            {farms.data && farms.data.length > 1 ? (
              <select aria-label="Farm" value={farm.id} onChange={(e) => setFarmId(e.target.value)}>
                {farms.data.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="name">{farm.name}</span>
            )}
            <span className="env">
              {farm.isSynthetic ? 'SYNTHETIC · ' : ''}
              {env}
            </span>
            <span className="label">Rule set {line ? `${line.line} v${line.version}` : '—'}</span>
          </div>
        )}
        <div className="nav">
          {NAV.map(([key, label, icon]) => [
            key === 'governance' && <div key="sep" className="nav-sep" role="presentation" />,
            <a key={key} href={`#/${key}`} className={active === key ? 'active' : ''} aria-current={active === key ? 'page' : undefined}>
              <Icon name={icon} />
              {label}
            </a>,
          ])}
        </div>
        <div className="actor">
          <label htmlFor="actor">Acting as</label>
          <div className="actor-row">
            <span className="avatar" aria-hidden="true">
              {initials(user?.name)}
            </span>
            <select id="actor" value={effectiveUserId ?? ''} onChange={(e) => chooseUser(e.target.value)}>
              <option value="">— select a user —</option>
              {(users.data ?? []).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
          <span className="roles">{roles.length ? roles.join(' · ').replaceAll('_', ' ') : 'No role on this farm'}</span>
        </div>
        {STANDALONE && <LocalDataBox />}
      </nav>

      <div className="content">
        {farm?.isSynthetic && (
          <div className="banner" role="note">
            SYNTHETIC DEMO DATA — values exercise software pathways only. Not real farm data, not scientific thresholds.
          </div>
        )}
        {(farms.error || users.error) && (
          <div className="page">
            <ErrorBox error={farms.error ?? users.error} />
          </div>
        )}
        {!farms.data && !farms.error && (
          <div className="page">
            <p className="muted">{STANDALONE ? 'Starting the decision engine and database in your browser…' : 'Loading…'}</p>
          </div>
        )}
        {farms.data && farms.data.length === 0 && (
          <div className="page">
            <div className="callout warn">
              The database has no farm yet. Run <code>npm run db:reset</code> to load the SYNTHETIC DEMO farm.
            </div>
          </div>
        )}
        {props && route.page === 'overview' && <OverviewPage {...props} />}
        {props && route.page === 'data' && <DataPage {...props} />}
        {props && route.page === 'workspace' && <WorkspacePage {...props} />}
        {props && route.page === 'decision' && route.arg && <CardPage {...props} decisionId={route.arg} />}
        {props && route.page === 'library' && <LibraryPage {...props} />}
        {props && route.page === 'governance' && <GovernancePage {...props} />}
        {props && route.page === 'report' && <ReportPage {...props} />}
        {props && route.page === 'audit' && <AuditPage {...props} />}
      </div>
    </div>
  );
}
