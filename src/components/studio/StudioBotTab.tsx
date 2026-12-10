import { Play } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useAuth } from '@/src/lib/AuthContext';
import { runBotCommand } from '@/src/lib/hubApi';
import { PebbleCard } from '../ui/PebbleCard';
import type { StudioOutletContext } from '../StudioShell';
import { BotSetupPanel } from './BotSetupPanel';

export function StudioBotTab() {
  const { streamerProfile, onNotify } = useOutletContext<StudioOutletContext>();
  const { getIdToken } = useAuth();
  const [botScope, setBotScope] = useState<'ranked' | 'all'>('ranked');
  const [testCmd, setTestCmd] = useState('!kd');
  const [cmdOutput, setCmdOutput] = useState<string | null>(null);
  const [cmdBusy, setCmdBusy] = useState(false);

  const handleRunCommand = async (e?: FormEvent, overrideCmd?: string) => {
    if (e) e.preventDefault();
    const cmd = (overrideCmd ?? testCmd).trim();
    if (!cmd) return;
    if (overrideCmd) setTestCmd(overrideCmd);
    setCmdBusy(true);
    try {
      const token = await getIdToken();
      const res = await runBotCommand(cmd, botScope, token);
      setCmdOutput(res.reply);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to execute bot command.';
      setCmdOutput(msg);
      onNotify(msg);
    } finally {
      setCmdBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-ink">
            Chat Bot &amp; Macros
          </h1>
          <p className="text-xs text-ink-2">
            Nightbot, StreamElements, BotRix, and Streamlabs $readapi() commands.
          </p>
        </div>
        <div className="inline-flex rounded-full bg-inset p-0.5 text-xs font-medium">
          <button
            type="button"
            onClick={() => setBotScope('ranked')}
            className={`rounded-full px-3 py-1 transition-colors cursor-pointer ${
              botScope === 'ranked'
                ? 'bg-surface text-ink'
                : 'text-ink-2 hover:text-ink'
            }`}
          >
            Ranked
          </button>
          <button
            type="button"
            onClick={() => setBotScope('all')}
            className={`rounded-full px-3 py-1 transition-colors cursor-pointer ${
              botScope === 'all'
                ? 'bg-surface text-ink'
                : 'text-ink-2 hover:text-ink'
            }`}
          >
            All Modes
          </button>
        </div>
      </div>

      <PebbleCard className="space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-ink">
              Live Bot Command Preview
            </h2>
            <p className="text-[11px] text-ink-2">
              Test <code className="font-mono text-ink">POST /api/bot/command</code> with your current scope.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {['!rank', '!kd', '!stats', '!join'].map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={cmdBusy}
                onClick={() => void handleRunCommand(undefined, preset)}
                className="rounded-full bg-inset px-2.5 py-1 font-mono text-[11px] font-medium text-ink hover:text-accent-text disabled:opacity-50 cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleRunCommand} className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={testCmd}
            onChange={(e) => setTestCmd(e.target.value)}
            placeholder="e.g. !rank or !kd"
            aria-label="Bot command to test"
            className="h-9 min-w-[180px] flex-1 rounded-full bg-inset px-3 font-mono text-xs text-ink placeholder:text-ink-2 focus:outline-2 focus:outline-accent"
          />
          <button
            type="submit"
            disabled={cmdBusy || !testCmd.trim()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-accent-btn px-4 text-xs font-semibold text-accent-btn-fg transition-opacity hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            <Play className="size-3.5" strokeWidth={1.75} />
            <span>{cmdBusy ? 'Running...' : 'Run Command'}</span>
          </button>
        </form>

        {cmdOutput !== null && (
          <p className="rounded-row bg-inset px-3 py-2 font-mono text-xs text-ink break-words">
            {cmdOutput}
          </p>
        )}
      </PebbleCard>

      <BotSetupPanel
        streamerProfile={streamerProfile}
        botScope={botScope}
        onNotify={(_type, text) => onNotify(text)}
      />
    </div>
  );
}
