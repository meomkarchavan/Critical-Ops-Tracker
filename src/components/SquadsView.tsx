import { useNavigate } from 'react-router-dom';
import { CommunityHubView } from '@/src/components/CommunityHubView';
import { PebbleCard } from '@/src/components/ui/PebbleCard';
import type { UiLang } from '@/src/lib/i18n';

export interface SquadsViewProps {
  lang: UiLang;
  onNotify: (msg: string) => void;
}

export function SquadsView({ lang, onNotify }: SquadsViewProps) {
  const navigate = useNavigate();

  return (
    <div className="space-y-3">
      <PebbleCard>
        <h1 className="text-[22px] font-semibold tracking-tight text-ink">
          Squads
        </h1>
        <p className="mt-1 text-[12px] text-ink-2">
          Create or join a squad by invite code and track shared ranked progress.
        </p>
      </PebbleCard>

      <CommunityHubView
        lang={lang}
        forcedTab="squads"
        hideHeader
        onSelectPlayerId={(userId) => navigate(`/p/${userId}`)}
        onComparePlayer={(q) =>
          navigate(`/compare?a=${encodeURIComponent(q)}`)
        }
        onOpenAccount={() => navigate('/account')}
        onOpenSquad={(slug) =>
          navigate(`/squad/${encodeURIComponent(slug)}`)
        }
        onNotify={onNotify}
      />
    </div>
  );
}
