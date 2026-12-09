import { useNavigate } from 'react-router-dom';
import { LeaderboardsView } from '@/src/components/LeaderboardsView';
import { PebbleCard } from '@/src/components/ui/PebbleCard';

export function ClansDirectoryView() {
  const navigate = useNavigate();

  return (
    <div className="space-y-3">
      <PebbleCard>
        <h1 className="text-[22px] font-semibold tracking-tight text-ink">
          Clans Directory
        </h1>
        <p className="mt-1 text-[12px] text-ink-2">
          Top Critical Ops clans by ranked rating, roster activity, and recruitment status.
        </p>
      </PebbleCard>

      <LeaderboardsView
        section="clans"
        onSelectPlayerId={(userId) => navigate(`/p/${userId}`)}
        onComparePlayer={(q) =>
          navigate(`/compare?a=${encodeURIComponent(q)}`)
        }
      />
    </div>
  );
}
