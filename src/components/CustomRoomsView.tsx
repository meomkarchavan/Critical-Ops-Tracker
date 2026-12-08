import {
  Check,
  Clock,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Radio,
  RefreshCw,
  Server,
  ShieldCheck,
  Sliders,
  Trophy,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  AUTOHOST_GAME_MODES,
  ROOMS_BANNER_IMAGE,
  ROOM_PRESETS,
  getMapName,
} from '../lib/constants';
import type { AutohostGame, ServerStatusMap } from '../lib/types';

interface CustomRoomsViewProps {
  servers: ServerStatusMap;
  serversLoading: boolean;
  preselectedServerId: number | null;
  trackedRoomIds: number[];
  hostedGames: Record<number, AutohostGame>;
  expiredRoomIds: number[];
  pollingEnabled: boolean;
  isPollingNow: boolean;
  lastPolledAt: number | null;
  pollError: { title: string; message: string; code: string } | null;
  onTogglePolling: () => void;
  onPollNow: () => void;
  onAddTrackedRoom: (room: AutohostGame) => void;
  onTrackRoomById: (id: number) => void;
  onRemoveTrackedRoom: (id: number) => void;
  onSelectPlayerId: (userId: number) => void;
  onNotify: (message: string) => void;
  onRefreshServers: () => void;
}

const UPCOMING_CAPABILITIES = [
  {
    icon: Radio,
    title: 'Instant Official Server Provisioning',
    description:
      'Spin up official Critical Ops custom lobbies directly on any online regional server with an automatically generated join code.',
  },
  {
    icon: ShieldCheck,
    title: 'Remote Host & Tournament Controls',
    description:
      'Pre-assign room owners by IGN before players join, restart matches remotely, kick disruptive players, and close lobbies from the browser.',
  },
  {
    icon: Sliders,
    title: 'Live 5-Second Roster & Score Sync',
    description:
      'Monitor connected players, live Coalition vs. The Breach round scores, ping telemetry, and real-time K/D/A across up to 50 simultaneous rooms.',
  },
  {
    icon: Trophy,
    title: 'Automatic Match Result Archiving',
    description:
      'Capture completed match scoreboards, win conditions, and replay IDs the moment each scrim or tournament map finishes.',
  },
];

export function CustomRoomsView({
  servers,
  serversLoading,
  preselectedServerId,
  onNotify,
  onRefreshServers,
}: CustomRoomsViewProps) {
  const [bannerFailed, setBannerFailed] = useState(false);

  const serverList = useMemo(
    () =>
      Object.entries(servers)
        .map(([id, info]) => ({ id: Number(id), ...info }))
        .sort((a, b) => {
          if (a.status !== b.status) return a.status === 'online' ? -1 : 1;
          return a.name.localeCompare(b.name);
        }),
    [servers]
  );

  const onlineServers = useMemo(
    () => serverList.filter((s) => s.status === 'online'),
    [serverList]
  );

  const [serverId, setServerId] = useState<string>('');
  const [roomName, setRoomName] = useState<string>('COPS Scrim 5v5');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [gameModeId, setGameModeId] = useState<number>(15847);
  const [mapId, setMapId] = useState<number>(619);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    if (preselectedServerId && servers[String(preselectedServerId)]?.status === 'online') {
      setServerId(String(preselectedServerId));
      return;
    }
    if (!serverId && onlineServers.length > 0) {
      setServerId(String(onlineServers[0].id));
    }
  }, [preselectedServerId, servers, onlineServers, serverId]);

  const activeMode = useMemo(
    () => AUTOHOST_GAME_MODES.find((m) => m.id === gameModeId) ?? AUTOHOST_GAME_MODES[0],
    [gameModeId]
  );

  useEffect(() => {
    if (!activeMode.validMapIds.includes(mapId)) {
      setMapId(activeMode.validMapIds[0]);
    }
  }, [activeMode, mapId]);

  const applyPreset = (presetId: string) => {
    const preset = ROOM_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setRoomName(preset.roomName);
    setGameModeId(preset.gameModeId);
    setMapId(preset.mapId);
  };

  const selectedServerName =
    servers[serverId]?.name ?? (serverId ? `Server #${serverId}` : 'Any Online Region');

  const formattedLobbySetup = [
    `Critical Ops Custom Lobby`,
    `Room: ${roomName.trim() || 'Custom Match'}`,
    `Server: ${selectedServerName}`,
    `Mode: ${activeMode.name}`,
    `Map: ${getMapName(mapId)}`,
    password.trim() ? `Password: ${password.trim()}` : `Access: Open Lobby`,
  ].join(' · ');

  const handleCopySetup = async () => {
    try {
      await navigator.clipboard.writeText(formattedLobbySetup);
      setCopied(true);
      onNotify('Copied formatted lobby setup for in-game hosting or Discord.');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Unable to access clipboard in this browser context.');
    }
  };

  return (
    <div className="space-y-8 pb-16">
      {/* Studio Coming Soon Banner */}
      <section className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#121720]">
        {!bannerFailed ? (
          <img
            src={ROOMS_BANNER_IMAGE}
            alt="Critical Ops custom room tactical staging bay"
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
            className="absolute inset-0 h-full w-full object-cover object-center opacity-45"
          />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#141C27] via-[#0F141D] to-[#0A0D12]"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#0A0D12]/95 via-[#0A0D12]/80 to-[#0A0D12]/55"
        />

        <div className="relative z-10 flex flex-col gap-5 px-6 py-9 sm:px-8 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-2.5">
            <p className="inline-flex items-center gap-2 text-xs font-semibold text-amber-400">
              <Clock className="h-3.5 w-3.5" />
              Coming Soon · Critical Ops Partner Autohost Integration
            </p>
            <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-5xl">
              Custom Room Studio & Live Autohost
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              Automated room creation via Critical Ops Autohost requires partner API approval from
              Critical Force and is coming soon. In the meantime, plan your scrim settings against
              live regional server availability and copy formatted lobby details for in-game
              hosting.
            </p>
          </div>

          <button
            type="button"
            onClick={onRefreshServers}
            disabled={serversLoading}
            className="inline-flex h-10 items-center gap-2 self-start rounded-md border border-white/15 bg-[#0A0D12]/85 px-4 text-xs font-medium text-slate-200 transition-colors hover:bg-white/[0.08] whitespace-nowrap shrink-0 lg:self-end cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${serversLoading ? 'animate-spin' : ''}`} />
            Refresh Live Servers
          </button>
        </div>
      </section>

      {/* Split Layout: Working Scrim Planner (Left) + Coming Soon Autohost Preview & Live Servers (Right) */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left: Interactive Scrim & Lobby Planner */}
        <section className="space-y-6 lg:col-span-5">
          <div className="space-y-2.5">
            <h2 className="font-display text-xl font-bold text-white">Scrim & Match Presets</h2>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {ROOM_PRESETS.map((preset) => {
                const isSelected =
                  gameModeId === preset.gameModeId && mapId === preset.mapId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={`rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-amber-500/60 bg-amber-500/[0.08]'
                        : 'border-white/[0.08] bg-[#121720] hover:border-white/20'
                    }`}
                  >
                    <p className="text-xs font-semibold text-white">{preset.label}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">{preset.subtitle}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-4 rounded-xl border border-white/[0.08] bg-[#121720] p-5">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h2 className="font-display text-2xl font-bold text-white">Lobby Setup Planner</h2>
              <span className="text-xs text-slate-400">Manual Hosting Ready</span>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="room-server" className="block text-xs font-medium text-slate-300">
                Target Regional Server ({onlineServers.length} online)
              </label>
              <select
                id="room-server"
                value={serverId}
                onChange={(e) => setServerId(e.target.value)}
                disabled={serversLoading || serverList.length === 0}
                className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-sm text-white focus:border-amber-500 focus:outline-none disabled:opacity-50"
              >
                {serverList.length === 0 ? (
                  <option value="">Loading regional servers...</option>
                ) : (
                  serverList.map((s) => (
                    <option key={s.id} value={String(s.id)} disabled={s.status !== 'online'}>
                      {s.name} (ID {s.id}) — {s.status === 'online' ? 'Online' : 'Offline'}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="room-name" className="block text-xs font-medium text-slate-300">
                Room Name
              </label>
              <input
                id="room-name"
                type="text"
                maxLength={32}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="e.g., EU Scrim Match #1"
                className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-sm text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="room-mode" className="block text-xs font-medium text-slate-300">
                  Game Mode
                </label>
                <select
                  id="room-mode"
                  value={gameModeId}
                  onChange={(e) => setGameModeId(Number(e.target.value))}
                  className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-sm text-white focus:border-amber-500 focus:outline-none"
                >
                  {AUTOHOST_GAME_MODES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="room-map" className="block text-xs font-medium text-slate-300">
                  Map ({activeMode.validMapIds.length} valid)
                </label>
                <select
                  id="room-map"
                  value={mapId}
                  onChange={(e) => setMapId(Number(e.target.value))}
                  className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] px-3 text-sm text-white focus:border-amber-500 focus:outline-none"
                >
                  {activeMode.validMapIds.map((mid) => (
                    <option key={mid} value={mid}>
                      {getMapName(mid)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <p className="text-xs text-slate-400">{activeMode.description}</p>

            <div className="space-y-1.5">
              <label htmlFor="room-password" className="block text-xs font-medium text-slate-300">
                Room Password (optional)
              </label>
              <div className="relative">
                <input
                  id="room-password"
                  type={showPassword ? 'text' : 'password'}
                  maxLength={32}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Optional password for private scrims"
                  className="h-10 w-full rounded-md border border-white/10 bg-[#0A0D12] pl-3 pr-10 text-sm text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="rounded-lg border border-white/[0.06] bg-[#0D1118] p-3 text-xs text-slate-300 font-mono leading-relaxed">
              {formattedLobbySetup}
            </div>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={handleCopySetup}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-md bg-amber-500 px-5 text-sm font-semibold text-[#0A0D12] transition-colors hover:bg-amber-400 cursor-pointer"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? 'Copied Lobby Setup' : 'Copy Lobby Setup'}
              </button>

              <button
                type="button"
                disabled
                className="flex h-10 w-full items-center justify-center gap-2 rounded-md border border-white/10 bg-white/[0.03] px-4 text-xs font-medium text-slate-400 cursor-not-allowed"
              >
                <Lock className="h-3.5 w-3.5 text-amber-400/80" />
                Automated Autohost Launch · Coming Soon
              </button>
            </div>
          </div>
        </section>

        {/* Right: Coming Soon Roadmap + Live Regional Server Readiness */}
        <section className="space-y-6 lg:col-span-7">
          <div className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-5">
            <div className="space-y-1.5 border-b border-white/[0.08] pb-4">
              <p className="text-xs font-semibold text-amber-400">
                Coming Soon · Partner Autohost API
              </p>
              <h2 className="font-display text-2xl font-bold text-white">
                What Unlocks With Automated Room Hosting
              </h2>
              <p className="text-sm text-slate-400">
                Critical Force restricts automated custom room creation to approved partner tokens.
                Once enabled on your API token, this workspace activates full tournament hosting
                without changing your workflow.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              {UPCOMING_CAPABILITIES.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="space-y-2">
                    <div className="flex items-center gap-2.5 text-white">
                      <Icon className="h-4 w-4 shrink-0 text-amber-400" />
                      <h3 className="text-sm font-semibold">{item.title}</h3>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-400">{item.description}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live Regional Server Status Directory */}
          <div className="rounded-xl border border-white/[0.08] bg-[#121720] overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
              <div>
                <h2 className="font-display text-xl font-bold text-white">
                  Live Regional Game Servers
                </h2>
                <p className="text-xs text-slate-400">
                  Real-time server availability from Critical Ops Public API v2
                </p>
              </div>
              <span className="font-mono text-xs text-emerald-400 tabular-nums">
                {onlineServers.length} / {serverList.length} Online
              </span>
            </div>

            {serversLoading ? (
              <div className="divide-y divide-white/[0.05]">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div key={idx} className="flex items-center justify-between px-5 py-3">
                    <span className="h-4 w-28 animate-pulse rounded bg-white/10" />
                    <span className="h-4 w-16 animate-pulse rounded bg-white/10" />
                  </div>
                ))}
              </div>
            ) : serverList.length === 0 ? (
              <div className="px-5 py-10 text-center text-sm text-slate-400">
                <Server className="mx-auto mb-2 h-6 w-6 text-slate-600" />
                Regional server list unavailable right now.
              </div>
            ) : (
              <div className="grid grid-cols-1 divide-y divide-white/[0.05] sm:grid-cols-2 sm:divide-y-0">
                {serverList.map((srv) => {
                  const isOnline = srv.status === 'online';
                  const isSelected = String(srv.id) === serverId;
                  return (
                    <button
                      key={srv.id}
                      type="button"
                      disabled={!isOnline}
                      onClick={() => setServerId(String(srv.id))}
                      className={`flex items-center justify-between gap-3 border-b border-white/[0.05] px-5 py-3 text-left text-sm transition-colors sm:odd:border-r ${
                        isSelected
                          ? 'bg-amber-500/[0.08]'
                          : 'hover:bg-white/[0.02]'
                      } disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium text-white">{srv.name}</p>
                        <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                          Server ID {srv.id}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-medium shrink-0 ${
                          isOnline ? 'text-emerald-400' : 'text-red-400'
                        }`}
                      >
                        {isOnline ? (isSelected ? 'Selected' : 'Online') : 'Offline'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
