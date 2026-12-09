import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import type { StudioOutletContext } from '../StudioShell';
import { BotSetupPanel } from './BotSetupPanel';

export function StudioBotTab() {
  const { streamerProfile, onNotify } = useOutletContext<StudioOutletContext>();
  const [botScope, setBotScope] = useState<'ranked' | 'all'>('ranked');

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
            className={`rounded-full px-3 py-1 transition-colors ${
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
            className={`rounded-full px-3 py-1 transition-colors ${
              botScope === 'all'
                ? 'bg-surface text-ink'
                : 'text-ink-2 hover:text-ink'
            }`}
          >
            All Modes
          </button>
        </div>
      </div>

      <BotSetupPanel
        streamerProfile={streamerProfile}
        botScope={botScope}
        onNotify={(_type, text) => onNotify(text)}
      />
    </div>
  );
}
