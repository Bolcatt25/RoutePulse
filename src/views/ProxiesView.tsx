import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Globe,
  RefreshCw,
  Search,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ProxyProtocol, ProxyRecord, ProxyValidationProgress } from '../../shared/types.ts';
import { downloadTextFile } from '../lib/api.ts';
import {
  Button,
  EmptyState,
  FieldLabel,
  KpiCard,
  Panel,
  PanelHeader,
  SectionIntro,
  SelectInput,
  TextInput,
} from '../components/ui.tsx';

export function ProxiesView({
  proxies,
  validation,
  onScrape,
  onImport,
  onValidate,
  onStopValidate,
  onPurgeDead,
  onClearAll,
  onNotify,
}: {
  proxies: ProxyRecord[];
  validation: ProxyValidationProgress;
  onScrape: (opts: { page: number; limit: number; protocol: string; country: string; mode: 'tcp' | 'http' }) => Promise<void>;
  onImport: (list: string, protocol: ProxyProtocol) => Promise<void>;
  onValidate: (opts: { mode: 'tcp' | 'http'; onlyUntested: boolean }) => Promise<void>;
  onStopValidate: () => Promise<void>;
  onPurgeDead: () => Promise<void>;
  onClearAll: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}) {
  const [rawList, setRawList] = useState('');
  const [importProtocol, setImportProtocol] = useState<ProxyProtocol>('http');
  const [scrapeLimit, setScrapeLimit] = useState(1000);
  const [scrapeProtocol, setScrapeProtocol] = useState('all');
  const [scrapeCountry, setScrapeCountry] = useState('');
  const [validationMode, setValidationMode] = useState<'tcp' | 'http'>('tcp');
  const [scraping, setScraping] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'all' | 'working' | 'dead' | 'untested'>('all');
  const [search, setSearch] = useState('');
  const [importingFile, setImportingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const workingProxies = useMemo(() => proxies.filter((p) => p.status === 'working'), [proxies]);
  const deadProxies = useMemo(() => proxies.filter((p) => p.status === 'dead'), [proxies]);
  const avgSpeed = useMemo(() => {
    const withLatency = workingProxies.filter((p) => typeof p.measuredLatencyMs === 'number');
    if (withLatency.length === 0) return null;
    return Math.round(withLatency.reduce((sum, p) => sum + (p.measuredLatencyMs ?? 0), 0) / withLatency.length);
  }, [workingProxies]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return proxies
      .filter((p) => {
        if (statusFilter !== 'all' && p.status !== statusFilter) return false;
        if (!q) return true;
        return (
          p.hostPort.toLowerCase().includes(q) ||
          p.country.toLowerCase().includes(q) ||
          p.primaryProtocol.toLowerCase().includes(q) ||
          p.anonymity.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const rank = { working: 0, testing: 1, untested: 2, dead: 3 };
        if (rank[a.status] !== rank[b.status]) return rank[a.status] - rank[b.status];
        const latA = a.measuredLatencyMs ?? a.geonodeLatencyMs ?? 99999;
        const latB = b.measuredLatencyMs ?? b.geonodeLatencyMs ?? 99999;
        return latA - latB;
      });
  }, [proxies, statusFilter, search]);

  const countryChartData = useMemo(() => {
    const counts = new Map<string, number>();
    const source = workingProxies.length > 0 ? workingProxies : proxies;
    for (const p of source) {
      counts.set(p.country, (counts.get(p.country) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([country, count]) => ({ country, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [workingProxies, proxies]);

  const handleScrape = async () => {
    setScraping(true);
    try {
      await onScrape({
        page: 1,
        limit: scrapeLimit,
        protocol: scrapeProtocol === 'all' ? '' : scrapeProtocol,
        country: scrapeCountry.trim().toUpperCase(),
        mode: validationMode,
      });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'GeoNode scrape failed.', 'error');
    } finally {
      setScraping(false);
    }
  };

  const handleImport = async () => {
    if (!rawList.trim()) {
      onNotify('Paste one or more IP:PORT lines first.', 'error');
      return;
    }
    try {
      await onImport(rawList, importProtocol);
      setRawList('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Import failed.', 'error');
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onNotify('Proxy file is too large (max 2 MB).', 'error');
      e.target.value = '';
      return;
    }
    setImportingFile(true);
    try {
      const text = await file.text();
      // Normalize CSV lines like "ip,port,user,pass" or "ip:port,..." into "ip:port..." lines
      const normalized = text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line && !line.startsWith('#'))
        .map((line) => {
          if (line.includes(':') && !line.includes(',')) return line;
          const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, '')).filter(Boolean);
          if (cols.length >= 2 && /^\d{1,3}(\.\d{1,3}){3}$/.test(cols[0]) && /^\d+$/.test(cols[1])) {
            return cols.slice(0, 4).join(':');
          }
          return line;
        })
        .join('\n');

      if (!normalized.trim()) {
        onNotify('Selected file contains no valid proxy lines.', 'error');
        return;
      }
      await onImport(normalized, importProtocol);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to import proxy file.', 'error');
    } finally {
      setImportingFile(false);
      e.target.value = '';
    }
  };

  const handleExportWorking = () => {
    if (workingProxies.length === 0) {
      onNotify('No working proxies to export yet.', 'info');
      return;
    }
    const content = workingProxies
      .map((p) => `${p.primaryProtocol}://${p.username && p.password ? `${p.username}:${p.password}@` : ''}${p.hostPort}`)
      .join('\n');
    downloadTextFile('routepulse-working-proxies.txt', content);
    onNotify(`Exported ${workingProxies.length} working proxies.`, 'success');
  };

  const progressPct = validation.total > 0 ? Math.round((validation.checked / validation.total) * 100) : 0;

  return (
    <div className="h-[calc(100vh-56px-32px)] sm:h-[calc(100vh-56px-48px)] min-h-[420px] flex flex-col overflow-hidden gap-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.csv,.list,text/plain,text/csv"
        className="hidden"
        onChange={(e) => void handleImportFile(e)}
      />

      {/* Fixed header, KPIs, and live progress bar */}
      <div className="shrink-0 space-y-4">
        <SectionIntro
          title="Proxies"
          description="Scrape free proxies directly from GeoNode, test live reachability, and automatically route traffic through working endpoints."
          actions={
            <>
              <Button
                variant="primary"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={importingFile}
              >
                <Upload className="w-3.5 h-3.5" />
                {importingFile ? 'Importing...' : 'Import File'}
              </Button>
              <Button variant="secondary" size="sm" onClick={handleExportWorking} disabled={workingProxies.length === 0}>
                <Download className="w-3.5 h-3.5" />
                Export Working
              </Button>
              <Button variant="secondary" size="sm" onClick={() => void onPurgeDead()} disabled={deadProxies.length === 0}>
                Purge Dead
              </Button>
            </>
          }
        />

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard label="Working Proxies" value={workingProxies.length} subtext="Verified reachable" tone="success" />
          <KpiCard label="Dead Proxies" value={deadProxies.length} subtext="Failed probe" tone="danger" />
          <KpiCard label="Total Loaded" value={proxies.length} subtext="GeoNode + manual" tone="accent" />
          <KpiCard label="Avg Speed (ms)" value={avgSpeed !== null ? `${avgSpeed}ms` : '—'} subtext="Measured RTT" tone="warning" />
        </div>

        {/* Live validation progress bar */}
        {validation.running && (
          <Panel className="px-5 py-3.5">
            <div className="flex items-center justify-between gap-4 mb-2 text-xs">
              <span className="font-medium text-slate-900 dark:text-slate-100">
                Scanning proxies ({validation.mode.toUpperCase()} probe) · {validation.checked} / {validation.total}
              </span>
              <div className="flex items-center gap-4">
                <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                  {validation.working} working
                </span>
                <span className="font-mono tabular-nums text-rose-600 dark:text-rose-400">
                  {validation.dead} dead
                </span>
                <Button size="sm" variant="danger" onClick={() => void onStopValidate()}>
                  <Square className="w-3 h-3 fill-current" />
                  Stop
                </Button>
              </div>
            </div>
            <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-teal-600 dark:bg-teal-400 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </Panel>
        )}
      </div>

      {/* Inner scrollable section only */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-5 overscroll-contain">
        {/* Top Row: Importer / GeoNode Scraper + Country Chart */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <Panel className="xl:col-span-7">
          <PanelHeader
            title="Scrape & Import Proxies"
            subtitle="Source: proxylist.geonode.com/api/proxy-list sorted by fastest responseTime"
          />
          <div className="p-5 space-y-5">
            {/* GeoNode Scraper Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <FieldLabel>Fetch Limit</FieldLabel>
                <SelectInput value={scrapeLimit} onChange={(e) => setScrapeLimit(Number(e.target.value))}>
                  <option value={250}>250 proxies</option>
                  <option value={500}>500 proxies</option>
                  <option value={1000}>1000 proxies (max)</option>
                </SelectInput>
              </div>
              <div>
                <FieldLabel>Protocol Filter</FieldLabel>
                <SelectInput value={scrapeProtocol} onChange={(e) => setScrapeProtocol(e.target.value)}>
                  <option value="all">All Protocols</option>
                  <option value="http">HTTP</option>
                  <option value="https">HTTPS</option>
                  <option value="socks4">SOCKS4</option>
                  <option value="socks5">SOCKS5</option>
                </SelectInput>
              </div>
              <div>
                <FieldLabel>Country (optional)</FieldLabel>
                <TextInput
                  placeholder="e.g. US, DE, GB"
                  maxLength={2}
                  value={scrapeCountry}
                  onChange={(e) => setScrapeCountry(e.target.value.toUpperCase())}
                  className="font-mono uppercase"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button variant="success" onClick={handleScrape} disabled={scraping || validation.running}>
                <Globe className={`w-4 h-4 ${scraping || validation.running ? 'animate-spin' : ''}`} />
                {scraping ? 'Fetching GeoNode...' : validation.running ? 'Scanning...' : 'Scrape & Scan Working'}
              </Button>

              <SelectInput
                value={validationMode}
                onChange={(e) => setValidationMode(e.target.value as 'tcp' | 'http')}
                className="w-36"
                aria-label="Validation method"
              >
                <option value="tcp">TCP Probe</option>
                <option value="http">HTTP Handshake</option>
              </SelectInput>

              <Button
                variant="primary"
                onClick={() => void onValidate({ mode: validationMode, onlyUntested: false })}
                disabled={proxies.length === 0 || validation.running}
              >
                <CheckCircle2 className="w-4 h-4" />
                Validate All
              </Button>

              <Button
                variant="danger"
                onClick={() => void onClearAll()}
                disabled={proxies.length === 0}
                className="ml-auto"
              >
                <Trash2 className="w-4 h-4" />
                Clear
              </Button>
            </div>

            <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
              <FieldLabel>Manual Paste (IP:PORT or IP:PORT:USER:PASS, one per line)</FieldLabel>
              <textarea
                rows={4}
                value={rawList}
                onChange={(e) => setRawList(e.target.value)}
                placeholder={'203.0.113.10:8080\n198.51.100.24:3128:user:pass'}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/70 p-3 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30 focus:border-teal-500"
              />
              <div className="flex flex-wrap items-center gap-2.5">
                <SelectInput
                  value={importProtocol}
                  onChange={(e) => setImportProtocol(e.target.value as ProxyProtocol)}
                  className="w-32"
                >
                  <option value="http">HTTP</option>
                  <option value="https">HTTPS</option>
                  <option value="socks4">SOCKS4</option>
                  <option value="socks5">SOCKS5</option>
                </SelectInput>
                <Button variant="secondary" onClick={handleImport}>
                  <Upload className="w-4 h-4" />
                  Load Proxies
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={importingFile}
                >
                  <Upload className="w-4 h-4" />
                  {importingFile ? 'Uploading...' : 'Import from File'}
                </Button>
              </div>
            </div>
          </div>
        </Panel>

        <Panel className="xl:col-span-5">
          <PanelHeader
            title={workingProxies.length > 0 ? 'Working Proxies by Country' : 'Pool Distribution by Country'}
            subtitle="Top 8 exit regions"
          />
          <div className="p-5 h-[290px]">
            {countryChartData.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-xs text-slate-500 dark:text-slate-400">
                Click <span className="font-semibold text-slate-700 dark:text-slate-200 mx-1">Scrape Proxies</span> to pull live GeoNode nodes and chart regional distribution.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={countryChartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <XAxis dataKey="country" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    cursor={{ fill: 'rgba(148,163,184,0.12)' }}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #334155',
                      borderRadius: '8px',
                      fontSize: '12px',
                      color: '#f8fafc',
                    }}
                  />
                  <Bar dataKey="count" fill="#0d9488" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </Panel>
      </div>

      {/* Proxy Status Table */}
      <Panel>
        <PanelHeader
          title="Proxy Status"
          subtitle={`${filtered.length} entries · Sorted by working status and fastest latency`}
          action={
            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
                {(['all', 'working', 'dead', 'untested'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                      statusFilter === tab
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
              <div className="relative w-44">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <TextInput
                  placeholder="Filter IP / CC..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-8 h-8 text-xs"
                />
              </div>
            </div>
          }
        />

        {filtered.length === 0 ? (
          <EmptyState
            title="No proxies loaded yet"
            description="Fetch up to 1000 fresh proxies from GeoNode — each proxy is scanned automatically and only working endpoints are added to your pool."
            action={
              <Button variant="success" onClick={handleScrape} disabled={scraping || validation.running}>
                <RefreshCw className={`w-4 h-4 ${scraping || validation.running ? 'animate-spin' : ''}`} />
                Scrape & Scan GeoNode
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-5">Proxy</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Country</th>
                  <th className="py-2.5 px-3">Anonymity</th>
                  <th className="py-2.5 px-3 text-right">Speed</th>
                  <th className="py-2.5 px-5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                {filtered.slice(0, 200).map((p) => {
                  const displayLatency = p.measuredLatencyMs ?? p.geonodeLatencyMs;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors">
                      <td className="py-2.5 px-5 font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {p.hostPort}
                        {p.source === 'manual' && (
                          <span className="ml-2 text-[10px] text-slate-400">manual</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono uppercase text-slate-600 dark:text-slate-300">
                        {p.protocols.join(', ')}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                        {p.country}{p.city ? ` · ${p.city}` : ''}
                      </td>
                      <td className="py-2.5 px-3 capitalize text-slate-500 dark:text-slate-400">
                        {p.anonymity}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {displayLatency !== null ? `${displayLatency}ms` : '—'}
                      </td>
                      <td className="py-2.5 px-5 text-right">
                        <span
                          className={`font-medium capitalize ${
                            p.status === 'working'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : p.status === 'dead'
                                ? 'text-rose-600 dark:text-rose-400'
                                : p.status === 'testing'
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : 'text-slate-400'
                          }`}
                        >
                          {p.status}
                          {p.status === 'dead' && p.errorReason ? ` (${p.errorReason})` : ''}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {filtered.length > 200 && (
              <div className="px-5 py-2.5 text-xs text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800">
                Showing first 200 of {filtered.length} proxies. Use search or status filter to narrow results.
              </div>
            )}
          </div>
        )}
      </Panel>
      </div>
    </div>
  );
}
