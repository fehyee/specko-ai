'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bell, CheckCheck, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';

import { cn } from '@sic-ai/ui';

import { AppShell } from '@/components/layout/AppShell';
import { SicSelect } from '@/components/ui/SicSelect';
import {
  createAlertRule,
  deleteAlertRule,
  evaluateAlertsNow,
  fetchAlertEvents,
  fetchAlertRules,
  markAlertRead,
  markAllAlertsRead,
  migrateLocalSmAlertRules,
  sourceLabel,
  updateAlertRule,
  type AlertRuleConfig,
  type AlertSource,
} from '@/lib/alerts';
import { toSpeckoPath } from '@/lib/product-links';
import { queryKeys, queryStaleTime } from '@/lib/query-keys';

const SOURCES: { id: AlertSource; label: string; hint: string }[] = [
  { id: 'SMART_MONEY', label: 'Smart Money', hint: 'SM board Δ% / value thresholds' },
  { id: 'WATCHLIST', label: 'Watchlist', hint: 'Watched tokens vs SM balance change' },
  { id: 'INVESTIGATION', label: 'Investigation', hint: 'New high-confidence findings' },
  { id: 'RISK', label: 'Risk spike', hint: 'Risk signals on watched addresses' },
  { id: 'GRAPH_PATH', label: 'Graph path', hint: 'Path between two wallets' },
];

const CHAINS = [
  { id: 'robinhood', label: 'Robinhood' },
  { id: 'ethereum', label: 'Ethereum' },
  { id: 'solana', label: 'Solana' },
  { id: 'base', label: 'Base' },
  { id: 'arbitrum', label: 'Arbitrum' },
  { id: 'bsc', label: 'BNB' },
] as const;

const RISK_LEVELS = [
  { id: 'medium' as const, label: 'Medium or higher' },
  { id: 'high' as const, label: 'High only' },
];

const CONFIDENCE_LEVELS = [
  { id: 'HIGH' as const, label: 'High only' },
  { id: 'MEDIUM' as const, label: 'Medium or higher' },
];

const inputClass =
  'h-9 w-full border border-sic-border bg-sic-background px-2 text-sm text-sic-foreground';

type Tab = 'inbox' | 'rules';

export default function AlertsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>('rules');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [source, setSource] = useState<AlertSource>('SMART_MONEY');
  const [minChange, setMinChange] = useState('10');
  const [minValue, setMinValue] = useState('');
  const [chains, setChains] = useState<string[]>(['robinhood', 'ethereum', 'solana', 'base']);
  const [chain, setChain] = useState('robinhood');
  const [addresses, setAddresses] = useState('');
  const [pathFrom, setPathFrom] = useState('');
  const [pathTo, setPathTo] = useState('');
  const [minRisk, setMinRisk] = useState<'medium' | 'high'>('medium');
  const [minConfidence, setMinConfidence] = useState<'HIGH' | 'MEDIUM'>('HIGH');
  const [notifyEmail, setNotifyEmail] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('');

  useEffect(() => {
    void (async () => {
      const n = await migrateLocalSmAlertRules();
      if (n > 0) {
        setStatus(`Migrated ${n} local Smart Money rule(s) to the server`);
        void queryClient.invalidateQueries({ queryKey: queryKeys.alertRules });
      }
    })();
  }, [queryClient]);

  const eventsQuery = useQuery({
    queryKey: queryKeys.alertEvents(unreadOnly ? 'unread' : 'all'),
    queryFn: () => fetchAlertEvents({ unreadOnly, limit: 60 }),
    staleTime: queryStaleTime.alerts,
    refetchInterval: 30_000,
  });

  const rulesQuery = useQuery({
    queryKey: queryKeys.alertRules,
    queryFn: fetchAlertRules,
    staleTime: queryStaleTime.alerts,
  });

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ['alerts'] });
  };

  function toggleChain(id: string) {
    setChains((prev) => {
      if (prev.includes(id)) {
        if (prev.length === 1) return prev;
        return prev.filter((c) => c !== id);
      }
      return [...prev, id];
    });
  }

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setStatus(null);
    try {
      const config: AlertRuleConfig = {};
      if (source === 'SMART_MONEY' || source === 'WATCHLIST') {
        if (minChange) config.minChange24hPct = Number(minChange);
        if (minValue) config.minValueUsd = Number(minValue);
        config.chains = chains.length ? chains : ['robinhood', 'ethereum', 'solana', 'base'];
      }
      if (source === 'RISK') {
        config.chain = chain;
        config.addresses = addresses
          .split(/[\s,]+/)
          .map((a) => a.trim())
          .filter(Boolean);
        config.minRisk = minRisk;
      }
      if (source === 'GRAPH_PATH') {
        config.chain = chain;
        config.pathFrom = pathFrom.trim();
        config.pathTo = pathTo.trim();
      }
      if (source === 'INVESTIGATION') {
        config.minConfidence = minConfidence;
      }

      await createAlertRule({
        name: name.trim() || `${sourceLabel(source)} rule`,
        source,
        config,
        notifyInApp: true,
        notifyEmail,
        webhookUrl: webhookUrl.trim() || null,
      });
      setName('');
      setWebhookUrl('');
      setAddresses('');
      setPathFrom('');
      setPathTo('');
      setStatus('Rule created');
      invalidateAll();
      setTab('rules');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Create failed');
    } finally {
      setBusy(false);
    }
  }

  async function onEvaluate() {
    setBusy(true);
    try {
      const result = await evaluateAlertsNow();
      setStatus(`Evaluated ${result.rules} rule(s) · fired ${result.fired}`);
      invalidateAll();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Evaluate failed');
    } finally {
      setBusy(false);
    }
  }

  const toggleRule = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) =>
      updateAlertRule(id, { enabled }),
    onSuccess: invalidateAll,
  });

  function goBack() {
    if (window.history.length > 1) {
      router.back();
      return;
    }
    router.push('/app');
  }

  return (
    <AppShell>
      <div data-tour="alerts-list" className="space-y-4">
        <button
          type="button"
          onClick={goBack}
          className="inline-flex items-center gap-2 text-sm text-sic-muted transition-colors hover:text-sic-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden strokeWidth={1.75} />
          Back
        </button>
        <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-[10px] tracking-[0.2em] text-sic-primary uppercase">
              Monitor
            </p>
            <h1 className="mt-1 font-display text-2xl tracking-wide text-sic-foreground">
              Alerts
            </h1>
            <p className="mt-1 text-sm text-sic-muted">
              Inbox + rules — Smart Money, watchlist, investigations, risk, and graph paths.
              Email and optional app notifications (Slack, Discord, Zapier).
            </p>
          </div>
          <div data-tour="alerts-actions" className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void onEvaluate()}
              disabled={busy}
              className="inline-flex h-9 items-center gap-1.5 border border-sic-border px-3 text-sm text-sic-foreground disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Run now
            </button>
            <button
              type="button"
              onClick={() => {
                void markAllAlertsRead().then(invalidateAll);
              }}
              className="inline-flex h-9 items-center gap-1.5 border border-sic-border px-3 text-sm text-sic-muted hover:text-sic-foreground"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Mark all read
            </button>
          </div>
        </section>

        <div data-tour="alerts-tabs" className="flex gap-1 border-b border-sic-border">
          {([
            { id: 'inbox' as const, label: 'Inbox' },
            { id: 'rules' as const, label: 'Rules' },
          ]).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                'border-b-2 px-3 py-2 font-mono text-[11px] tracking-wide uppercase',
                tab === item.id
                  ? 'border-sic-primary text-sic-primary'
                  : 'border-transparent text-sic-muted hover:text-sic-foreground',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {status ? <p className="text-xs text-sic-muted">{status}</p> : null}

        {tab === 'inbox' ? (
          <section data-tour="alerts-inbox" className="space-y-3">
            <label className="inline-flex items-center gap-2 text-xs text-sic-muted">
              <input
                type="checkbox"
                checked={unreadOnly}
                onChange={(e) => setUnreadOnly(e.target.checked)}
              />
              Unread only
            </label>

            {eventsQuery.isLoading ? (
              <div className="flex items-center gap-2 py-16 justify-center text-sic-muted">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading inbox…
              </div>
            ) : !eventsQuery.data?.length ? (
              <div className="border border-dashed border-sic-border px-4 py-16 text-center text-sm text-sic-muted">
                No alerts yet. Create a rule, then hit Run now (or wait for the server poller).
              </div>
            ) : (
              <ul className="divide-y divide-sic-border border border-sic-border">
                {eventsQuery.data.map((event) => {
                  const unread = !event.readAt;
                  const inner = (
                    <div className="flex items-start justify-between gap-3 px-3 py-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          {unread ? (
                            <span className="h-1.5 w-1.5 rounded-full bg-sic-primary" />
                          ) : null}
                          <p className="text-sm text-sic-foreground">{event.title}</p>
                          <span className="font-mono text-[9px] uppercase text-sic-muted">
                            {sourceLabel(event.source)}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-sic-muted">{event.body}</p>
                        <p className="mt-1 font-mono text-[10px] text-sic-muted">
                          {new Date(event.createdAt).toLocaleString()}
                          {event.emailedAt ? ' · emailed' : ''}
                          {event.webhookAt ? ' · app notified' : ''}
                        </p>
                      </div>
                      {unread ? (
                        <button
                          type="button"
                          className="shrink-0 font-mono text-[10px] uppercase text-sic-muted hover:text-sic-foreground"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            void markAlertRead(event.id).then(invalidateAll);
                          }}
                        >
                          Read
                        </button>
                      ) : null}
                    </div>
                  );
                  return (
                    <li
                      key={event.id}
                      className={cn(unread ? 'bg-sic-primary/5' : 'bg-sic-surface/20')}
                    >
                      {event.href ? (
                        <Link
                          href={toSpeckoPath(event.href) ?? event.href}
                          onClick={() => {
                            if (unread) void markAlertRead(event.id).then(invalidateAll);
                          }}
                          className="block hover:bg-sic-primary/5"
                        >
                          {inner}
                        </Link>
                      ) : (
                        inner
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
            <section data-tour="alerts-rules" className="space-y-2">
              {rulesQuery.isLoading ? (
                <p className="text-sm text-sic-muted">Loading rules…</p>
              ) : !rulesQuery.data?.length ? (
                <p className="border border-dashed border-sic-border px-4 py-10 text-center text-sm text-sic-muted">
                  No rules yet — create one on the right.
                </p>
              ) : (
                <ul className="divide-y divide-sic-border border border-sic-border">
                  {rulesQuery.data.map((rule) => (
                    <li key={rule.id} className="flex items-start justify-between gap-3 px-3 py-3">
                      <div className="min-w-0">
                        <p className="text-sm text-sic-foreground">{rule.name}</p>
                        <p className="font-mono text-[10px] text-sic-muted uppercase">
                          {sourceLabel(rule.source)}
                          {!rule.enabled ? ' · paused' : ''}
                          {rule.notifyEmail ? ' · email' : ''}
                          {rule.webhookUrl ? ' · app notify' : ''}
                        </p>
                        {rule.lastFiredAt ? (
                          <p className="mt-1 font-mono text-[10px] text-sic-muted">
                            Last fired {new Date(rule.lastFiredAt).toLocaleString()}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          className="border border-sic-border px-2 py-1 font-mono text-[9px] uppercase text-sic-muted"
                          onClick={() =>
                            toggleRule.mutate({ id: rule.id, enabled: !rule.enabled })
                          }
                        >
                          {rule.enabled ? 'Pause' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          className="border border-sic-border px-2 py-1 text-sic-muted hover:text-sic-danger"
                          onClick={() =>
                            void deleteAlertRule(rule.id).then(invalidateAll)
                          }
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <aside data-tour="alerts-create" className="border border-sic-border bg-sic-surface/30 p-3">
              <p className="mb-3 flex items-center gap-1.5 font-mono text-[10px] tracking-wide text-sic-muted uppercase">
                <Plus className="h-3 w-3" />
                New rule
              </p>
              <form onSubmit={onCreate} className="space-y-2">
                <label className="block">
                  <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">
                    Name
                  </span>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={inputClass}
                    placeholder="Optional"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">
                    Source
                  </span>
                  <SicSelect
                    value={source}
                    onChange={(v) => setSource(v as AlertSource)}
                    options={SOURCES.map((s) => ({ value: s.id, label: s.label }))}
                    className="block w-full"
                    aria-label="Source"
                  />
                  <span className="mt-1 block text-[11px] text-sic-muted">
                    {SOURCES.find((s) => s.id === source)?.hint}
                  </span>
                </label>

                {(source === 'SMART_MONEY' || source === 'WATCHLIST') && (
                  <>
                    <div>
                      <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">
                        Chains
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {CHAINS.map((item) => {
                          const active = chains.includes(item.id);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => toggleChain(item.id)}
                              className={cn(
                                'border px-2.5 py-1.5 font-mono text-[10px] tracking-wide uppercase transition-colors',
                                active
                                  ? 'border-sic-primary bg-sic-primary-muted text-sic-primary'
                                  : 'border-sic-border text-sic-muted hover:text-sic-foreground',
                              )}
                            >
                              {item.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <label className="block flex-1">
                        <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">
                          Min Δ%
                        </span>
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={minChange}
                          onChange={(e) => setMinChange(e.target.value)}
                          className={inputClass}
                        />
                      </label>
                      <label className="block flex-1">
                        <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">
                          Min $
                        </span>
                        <input
                          type="number"
                          min={0}
                          step={1000}
                          value={minValue}
                          onChange={(e) => setMinValue(e.target.value)}
                          className={inputClass}
                          placeholder="Optional"
                        />
                      </label>
                    </div>
                  </>
                )}

                {source === 'INVESTIGATION' && (
                  <label className="block">
                    <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">
                      Min confidence
                    </span>
                    <SicSelect
                      value={minConfidence}
                      onChange={(v) => setMinConfidence(v as 'HIGH' | 'MEDIUM')}
                      options={CONFIDENCE_LEVELS.map((item) => ({
                        value: item.id,
                        label: item.label,
                      }))}
                      className="block w-full"
                      aria-label="Min confidence"
                    />
                  </label>
                )}

                {source === 'RISK' && (
                  <>
                    <label className="block">
                      <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">
                        Chain
                      </span>
                      <SicSelect
                        value={chain}
                        onChange={setChain}
                        options={CHAINS.map((item) => ({
                          value: item.id,
                          label: item.label,
                        }))}
                        className="block w-full"
                        aria-label="Chain"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">
                        Min risk
                      </span>
                      <SicSelect
                        value={minRisk}
                        onChange={(v) => setMinRisk(v as 'medium' | 'high')}
                        options={RISK_LEVELS.map((item) => ({
                          value: item.id,
                          label: item.label,
                        }))}
                        className="block w-full"
                        aria-label="Min risk"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">
                        Addresses
                      </span>
                      <textarea
                        value={addresses}
                        onChange={(e) => setAddresses(e.target.value)}
                        rows={3}
                        className="w-full border border-sic-border bg-sic-background px-2 py-1 font-mono text-xs text-sic-foreground"
                        placeholder="One or more, comma/space separated"
                      />
                    </label>
                  </>
                )}

                {source === 'GRAPH_PATH' && (
                  <>
                    <label className="block">
                      <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">
                        Chain
                      </span>
                      <SicSelect
                        value={chain}
                        onChange={setChain}
                        options={CHAINS.map((item) => ({
                          value: item.id,
                          label: item.label,
                        }))}
                        className="block w-full"
                        aria-label="Chain"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">
                        From
                      </span>
                      <input
                        value={pathFrom}
                        onChange={(e) => setPathFrom(e.target.value)}
                        className={`${inputClass} font-mono text-xs`}
                        placeholder="Wallet address"
                        spellCheck={false}
                        autoComplete="off"
                      />
                    </label>
                    <label className="block">
                      <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">
                        To
                      </span>
                      <input
                        value={pathTo}
                        onChange={(e) => setPathTo(e.target.value)}
                        className={`${inputClass} font-mono text-xs`}
                        placeholder="Wallet address"
                        spellCheck={false}
                        autoComplete="off"
                      />
                    </label>
                  </>
                )}

                <div className="space-y-2 border-t border-sic-border pt-3">
                  <p className="font-mono text-[10px] tracking-wide text-sic-muted uppercase">
                    Delivery
                  </p>
                  <p className="text-[11px] text-sic-muted">
                    In-app is always on. Everything below is optional.
                  </p>
                  <label className="flex items-center gap-2 text-xs text-sic-muted">
                    <input
                      type="checkbox"
                      checked={notifyEmail}
                      onChange={(e) => setNotifyEmail(e.target.checked)}
                    />
                    Email me when this fires
                  </label>
                  <label className="block">
                    <span className="mb-1 block font-mono text-[10px] text-sic-muted uppercase">
                      Notify another app
                      <span className="ml-1 font-sans normal-case tracking-normal text-sic-muted/70">
                        (optional)
                      </span>
                    </span>
                    <input
                      value={webhookUrl}
                      onChange={(e) => setWebhookUrl(e.target.value)}
                      className="h-9 w-full border border-sic-border bg-sic-background px-2 font-mono text-xs"
                      placeholder="https://hooks.slack.com/…"
                      inputMode="url"
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <span className="mt-1 block text-[11px] text-sic-muted">
                      Paste a Slack, Discord, or Zapier webhook URL. Leave blank if you only want
                      in-app alerts.
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex h-9 w-full items-center justify-center gap-1.5 bg-sic-primary text-sm font-medium text-sic-background disabled:opacity-50"
                >
                  <Bell className="h-3.5 w-3.5" />
                  Save rule
                </button>
              </form>
            </aside>
          </div>
        )}
      </div>
    </AppShell>
  );
}
