import { CheckCircle2, Clock, Globe, RefreshCw, Search, Server, XCircle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { ServerStatusMap } from '../lib/types';

interface ServerStatusViewProps {
  servers: ServerStatusMap;
  serversLoading: boolean;
  lastCheckedAt: number | null;
  onRefreshServers: () => void;
}

interface ServerNode {
  id: number;
  name: string;
  status: string;
  isOnline: boolean;
  region: string;
}

const REGION_ORDER = [
  'Asia & India',
  'Europe',
  'North America',
  'South America',
  'Middle East',
  'Oceania',
  'Other Regions',
];

function classifyServerRegion(name: string): string {
  const n = name.toLowerCase();
  if (
    /\b(as|asia|sg|singapore|in|india|mumbai|chennai|delhi|bangalore|jp|japan|tokyo|kr|korea|seoul|hk|hong\s*kong|tw|taiwan|id|jakarta|ph|manila|th|bangkok|vn|vietnam|sea)\b/.test(
      n
    ) ||
    n.includes('asia') ||
    n.includes('singapore') ||
    n.includes('india') ||
    n.includes('mumbai') ||
    n.includes('tokyo')
  ) {
    return 'Asia & India';
  }
  if (
    /\b(eu|europe|de|frankfurt|germany|nl|amsterdam|uk|london|fr|paris|pl|warsaw|fi|helsinki|se|stockholm|ie|ireland|it|milan|es|madrid|ru|moscow|tr|istanbul)\b/.test(
      n
    ) ||
    n.includes('europe') ||
    n.includes('frankfurt') ||
    n.includes('amsterdam') ||
    n.includes('london')
  ) {
    return 'Europe';
  }
  if (
    /\b(na|us|usa|virginia|ohio|oregon|california|dallas|chicago|miami|nyc|ashburn|seattle|canada|toronto|mexico)\b/.test(
      n
    ) ||
    n.includes('us-') ||
    n.includes('us ') ||
    n.includes('north america') ||
    n.includes('america')
  ) {
    return 'North America';
  }
  if (
    /\b(sa|br|brazil|sao\s*paulo|argentina|chile|santiago|bogota|lima|latam)\b/.test(n) ||
    n.includes('south america') ||
    n.includes('brazil')
  ) {
    return 'South America';
  }
  if (
    /\b(me|dubai|uae|bahrain|doha|riyadh|saudi|qatar|oman|kuwait)\b/.test(n) ||
    n.includes('middle east')
  ) {
    return 'Middle East';
  }
  if (
    /\b(oc|au|australia|sydney|melbourne|nz|oceania)\b/.test(n) ||
    n.includes('oceania') ||
    n.includes('sydney')
  ) {
    return 'Oceania';
  }
  return 'Other Regions';
}

function formatCheckedTimestamp(ts: number | null): string {
  if (!ts) return 'Not checked yet';
  const date = new Date(ts);
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function ServerStatusView({
  servers,
  serversLoading,
  lastCheckedAt,
  onRefreshServers,
}: ServerStatusViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'online' | 'offline'>('all');
  const [selectedRegion, setSelectedRegion] = useState<string>('all');

  useEffect(() => {
    if (Object.keys(servers).length === 0 && !serversLoading) {
      onRefreshServers();
    }
  }, [servers, serversLoading, onRefreshServers]);

  const allNodes = useMemo<ServerNode[]>(() => {
    return Object.entries(servers)
      .map(([rawId, info]) => {
        const id = Number(rawId);
        const name = info?.name?.trim() || `Server #${rawId}`;
        const status = (info?.status ?? 'offline').toLowerCase();
        return {
          id,
          name,
          status,
          isOnline: status === 'online',
          region: classifyServerRegion(name),
        };
      })
      .sort((a, b) => {
        if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
  }, [servers]);

  const onlineCount = useMemo(() => allNodes.filter((n) => n.isOnline).length, [allNodes]);
  const offlineCount = allNodes.length - onlineCount;

  const availableRegions = useMemo(() => {
    const present = new Set(allNodes.map((n) => n.region));
    return REGION_ORDER.filter((r) => present.has(r));
  }, [allNodes]);

  const filteredNodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allNodes.filter((node) => {
      if (statusFilter === 'online' && !node.isOnline) return false;
      if (statusFilter === 'offline' && node.isOnline) return false;
      if (selectedRegion !== 'all' && node.region !== selectedRegion) return false;
      if (q && !node.name.toLowerCase().includes(q) && !String(node.id).includes(q)) {
        return false;
      }
      return true;
    });
  }, [allNodes, searchQuery, statusFilter, selectedRegion]);

  const groupedByRegion = useMemo(() => {
    const map = new Map<string, ServerNode[]>();
    for (const node of filteredNodes) {
      const list = map.get(node.region) ?? [];
      list.push(node);
      map.set(node.region, list);
    }
    return REGION_ORDER.filter((r) => map.has(r)).map((region) => {
      const nodes = map.get(region)!;
      const online = nodes.filter((n) => n.isOnline).length;
      return { region, nodes, online };
    });
  }, [filteredNodes]);

  const healthPercent =
    allNodes.length > 0 ? Math.round((onlineCount / allNodes.length) * 100) : null;

  return (
    <div className="space-y-6 pb-16">
      {/* Page Header */}
      <header className="flex flex-col gap-4 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-400">
            Live Regional Infrastructure
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Game Server Status
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-400">
            Real-time operational health across all Critical Ops regional game server nodes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#121720] px-3 py-2 text-xs text-slate-400">
            <Clock className="h-3.5 w-3.5 text-slate-500" />
            <span>Last checked:</span>
            <span className="font-mono text-slate-200 tabular-nums">
              {formatCheckedTimestamp(lastCheckedAt)}
            </span>
          </div>

          <button
            type="button"
            onClick={onRefreshServers}
            disabled={serversLoading}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-[#0A0D12] transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${serversLoading ? 'animate-spin' : ''}`} />
            {serversLoading ? 'Checking...' : 'Refresh Status'}
          </button>
        </div>
      </header>

      {/* Summary Strip */}
      <section aria-label="Server health summary" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-400">Nodes Online</p>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
            {serversLoading && allNodes.length === 0 ? (
              <span className="inline-block h-7 w-24 animate-pulse rounded bg-white/10" />
            ) : allNodes.length > 0 ? (
              <>
                <span className="text-emerald-400">{onlineCount}</span>
                <span className="text-slate-500"> / {allNodes.length}</span>
              </>
            ) : (
              '—'
            )}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {healthPercent !== null ? `${healthPercent}% operational availability` : 'Awaiting live feed'}
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-400">Offline / Maintenance</p>
            <XCircle className={`h-4 w-4 ${offlineCount > 0 ? 'text-red-400' : 'text-slate-600'}`} />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            {serversLoading && allNodes.length === 0 ? (
              <span className="inline-block h-7 w-16 animate-pulse rounded bg-white/10" />
            ) : (
              <span className={offlineCount > 0 ? 'text-red-400' : 'text-slate-300'}>
                {offlineCount}
              </span>
            )}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {offlineCount === 0 && allNodes.length > 0
              ? 'All tracked regions responding normally'
              : 'Nodes currently unavailable or restarting'}
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-400">Active Regions</p>
            <Globe className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
            {serversLoading && allNodes.length === 0 ? (
              <span className="inline-block h-7 w-16 animate-pulse rounded bg-white/10" />
            ) : (
              availableRegions.length
            )}
          </p>
          <p className="mt-1 text-xs text-slate-500">Grouped automatically by regional datacenter</p>
        </div>
      </section>

      {/* Filter Toolbar */}
      <section className="flex flex-col gap-3 rounded-xl border border-white/[0.08] bg-[#121720] p-4 md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by server name or node ID..."
            className="h-9 w-full rounded-lg border border-white/10 bg-[#0A0D12] pl-9 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-white/10 bg-[#0A0D12] p-0.5 text-xs">
            {(['all', 'online', 'offline'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`rounded-md px-3 py-1.5 font-medium capitalize transition-colors cursor-pointer ${
                  statusFilter === status
                    ? 'bg-amber-500 text-[#0A0D12] font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {status}
              </button>
            ))}
          </div>

          {availableRegions.length > 1 && (
            <select
              aria-label="Filter by region"
              value={selectedRegion}
              onChange={(e) => setSelectedRegion(e.target.value)}
              className="h-9 rounded-lg border border-white/10 bg-[#0A0D12] px-3 text-xs text-slate-200 focus:border-amber-500 focus:outline-none cursor-pointer"
            >
              <option value="all">All Regions ({allNodes.length})</option>
              {availableRegions.map((region) => (
                <option key={region} value={region}>
                  {region}
                </option>
              ))}
            </select>
          )}
        </div>
      </section>

      {/* Regional Server Directory */}
      {serversLoading && allNodes.length === 0 ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 9 }).map((_, i) => (
            <div
              key={i}
              className="h-20 animate-pulse rounded-xl border border-white/[0.06] bg-[#121720]"
            />
          ))}
        </div>
      ) : groupedByRegion.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#121720] px-6 py-12 text-center">
          <Server className="mx-auto h-8 w-8 text-slate-600" />
          <p className="mt-3 text-sm font-semibold text-white">
            {allNodes.length === 0
              ? 'No game servers returned yet'
              : 'No servers match your current filters'}
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {allNodes.length === 0
              ? 'Click Refresh Status to query the live Critical Ops regional server directory.'
              : 'Try clearing the search query or switching back to All regions and statuses.'}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {groupedByRegion.map(({ region, nodes, online }) => (
            <section key={region} className="space-y-3">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                <h2 className="font-display text-xl font-bold tracking-tight text-white">
                  {region}
                </h2>
                <span className="font-mono text-xs text-slate-400 tabular-nums">
                  <span className={online > 0 ? 'text-emerald-400' : 'text-red-400'}>{online}</span>
                  <span> / {nodes.length} online</span>
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {nodes.map((node) => (
                  <div
                    key={node.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#121720] px-4 py-3.5 transition-colors hover:border-white/15"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                          node.isOnline
                            ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-400'
                            : 'border-red-500/25 bg-red-500/10 text-red-400'
                        }`}
                      >
                        <Server className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-white">{node.name}</p>
                        <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                          Node #{node.id}
                        </p>
                      </div>
                    </div>

                    <div
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wide shrink-0 ${
                        node.isOnline
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                          : 'border-red-500/30 bg-red-500/10 text-red-400'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          node.isOnline ? 'bg-emerald-400' : 'bg-red-400'
                        }`}
                      />
                      {node.isOnline ? 'Online' : 'Offline'}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
