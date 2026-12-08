import { Check, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { getHumanErrorMessage, lookupSinglePlayer } from '../lib/copsApi';
import type { Profile } from '../lib/types';

export function StandingCheckerView() {
  const [query, setQuery] = useState('');
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setChecking(true);
    setError(null);
    try {
      const data = await lookupSinglePlayer(trimmed);
      setProfile(data);
    } catch (err) {
      setProfile(null);
      setError(getHumanErrorMessage(err).message);
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-16">
      <div>
        <h1 className="font-display text-4xl font-bold tracking-tight text-white">
          Account Standing Checker
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Verify whether a Critical Ops account has an active restriction or invite privacy block
          reported by the official Critical Ops Public API v2.
        </p>
      </div>

      <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6">
        <form onSubmit={handleSubmit} className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter exact Critical Ops IGN or numeric User ID..."
              className="h-11 w-full rounded-md border border-white/10 bg-[#0A0D12] pl-9 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-amber-500 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={checking || !query.trim()}
            className="h-11 rounded-md bg-amber-500 px-5 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {checking ? 'Checking...' : 'Check Standing'}
          </button>
        </form>

        {error && <p className="mt-3 text-xs text-red-400">{error}</p>}

        {profile && (
          <div className="mt-5 rounded-lg border border-white/[0.08] bg-[#0A0D12] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <Link
                  to={`/p/${profile.basic_info.user_id}`}
                  className="font-display text-2xl font-bold text-white hover:text-amber-400"
                >
                  {profile.clan?.basic_info?.tag ? `[${profile.clan.basic_info.tag}] ` : ''}
                  {profile.basic_info.name}
                </Link>
                <p className="font-mono text-xs text-slate-400 tabular-nums">
                  ID {profile.basic_info.user_id} · Level {profile.basic_info.player_level.level}
                </p>
              </div>

              {profile.ban ? (
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-red-400">
                  <ShieldAlert className="h-4 w-4" />
                  <span>
                    Restriction Active · Type {profile.ban.type} ·{' '}
                    {profile.ban.days_left > 0
                      ? `${profile.ban.days_left}d remaining`
                      : 'Permanent'}
                  </span>
                </div>
              ) : (
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-400">
                  <ShieldCheck className="h-4 w-4" />
                  <span>No Active Ban Reported</span>
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-3 text-xs text-slate-400">
              <div className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-slate-500" />
                <span>
                  Friend invites: {profile.blocked_friend_requests ? 'Blocked' : 'Open'} · Clan
                  invites: {profile.blocked_clan_requests ? 'Blocked' : 'Open'}
                </span>
              </div>
              <Link
                to={`/p/${profile.basic_info.user_id}`}
                className="font-semibold text-amber-400 hover:text-amber-300"
              >
                Open Full Profile →
              </Link>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
