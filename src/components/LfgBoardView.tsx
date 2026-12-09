import { useNavigate } from 'react-router-dom';
import { CommunityHubView } from '@/src/components/CommunityHubView';
import { PebbleCard } from '@/src/components/ui/PebbleCard';
import type { UiLang } from '@/src/lib/i18n';

export interface LfgBoardViewProps {
  lang: UiLang;
  onNotify: (msg: string) => void;
}

export function LfgBoardView({ lang, onNotify }: LfgBoardViewProps) {
  const navigate = useNavigate();

  return (
    <div className="space-y-3">
      <PebbleCard>
        <h1 className="text-[22px] font-semibold tracking-tight text-ink">
          LFG &amp; Scrims Board
        </h1>
        <p className="mt-1 text-[12px] text-ink-2">
          Find ranked teammates, scrim partners, and regional tryouts.
        </p>
      </PebbleCard>

      <CommunityHubView
        lang={lang}
        forcedTab="lfg"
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
