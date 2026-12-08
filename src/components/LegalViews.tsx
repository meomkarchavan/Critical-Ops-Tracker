import { ArrowLeft, ExternalLink, FileText, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

const KATSURA_YOUTUBE = 'https://www.youtube.com/@kat2ura';
const KATSURA_DISCORD = 'https://discord.gg/7BSqyR4rr';
const COPS_API_URL = 'https://criticalopsgame.com/api/';

export function TermsView() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-16">
      <div className="space-y-2 border-b border-white/[0.08] pb-5">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition-colors hover:text-amber-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Overview
        </Link>
        <div className="flex items-center gap-2.5 pt-1">
          <FileText className="h-5 w-5 text-amber-400" />
          <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Terms &amp; Conditions
          </h1>
        </div>
        <p className="text-sm text-slate-400">
          Rules, attributions, and usage terms for CopsHub (copshub.in).
        </p>
      </div>

      <div className="space-y-4">
        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-2">
          <h2 className="font-display text-xl font-semibold text-white">
            1. Unofficial Community Service
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            CopsHub (copshub.in) is an independent fan-made project created by{' '}
            <strong className="font-semibold text-white">Katsura</strong>. It is not affiliated
            with, endorsed by, or sponsored by Critical Force Oy, and is published in accordance
            with Critical Force&apos;s Fan Content Policy and Public API Terms of Use.
          </p>
        </section>

        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-2">
          <h2 className="font-display text-xl font-semibold text-white">
            2. Critical Ops &amp; Third-Party API Attribution
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            Game statistics, match history, leaderboards, and server status are retrieved via the
            official{' '}
            <a
              href={COPS_API_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-amber-400 hover:underline"
            >
              Critical Ops Public API
              <ExternalLink className="h-3 w-3" />
            </a>
            . Live stream status and embeds use public endpoints and embeds from YouTube, Twitch,
            and Kick, each subject to their respective Terms of Service. Critical Ops™ and all
            related trademarks belong to Critical Force Oy and their respective owners.
          </p>
        </section>

        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-2">
          <h2 className="font-display text-xl font-semibold text-white">
            3. Virtual Points &amp; Community Features
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            Points earned from quests, predictions, duels, and challenges are virtual entertainment
            points only. They have zero monetary value, cannot be bought, sold, cashed out, or
            transferred, and may be adjusted or reset for fairness.
          </p>
        </section>

        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-2">
          <h2 className="font-display text-xl font-semibold text-white">
            4. Fair Use &amp; Community Conduct
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            Users must not impersonate another player&apos;s In-Game Name, submit fake tournament
            results, spam the Replay Vault or LFG boards, or scrape and abuse public endpoints. We
            reserve the right to moderate, hide, or revoke access for violations.
          </p>
        </section>

        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-2">
          <h2 className="font-display text-xl font-semibold text-white">
            5. Disclaimer of Warranty
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            CopsHub is provided &ldquo;as is&rdquo; without warranties of any kind. Displayed
            statistics depend on Critical Force Public API availability and caching intervals.
          </p>
        </section>

        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-2">
          <h2 className="font-display text-xl font-semibold text-white">
            6. Contact &amp; Support
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            For disputes, takedown requests, or support, join Katsura&apos;s Discord at{' '}
            <a
              href={KATSURA_DISCORD}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-amber-400 hover:underline"
            >
              discord.gg/7BSqyR4rr
              <ExternalLink className="h-3 w-3" />
            </a>{' '}
            or visit{' '}
            <a
              href={KATSURA_YOUTUBE}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-amber-400 hover:underline"
            >
              youtube.com/@kat2ura
              <ExternalLink className="h-3 w-3" />
            </a>
            .
          </p>
        </section>
      </div>
    </div>
  );
}

export function PrivacyView() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-16">
      <div className="space-y-2 border-b border-white/[0.08] pb-5">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition-colors hover:text-amber-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Overview
        </Link>
        <div className="flex items-center gap-2.5 pt-1">
          <ShieldCheck className="h-5 w-5 text-emerald-400" />
          <h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Privacy Policy
          </h1>
        </div>
        <p className="text-sm text-slate-400">
          Plain-English summary of what CopsHub stores, how it is used, and your controls.
        </p>
      </div>

      <div className="space-y-4">
        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-2">
          <h2 className="font-display text-xl font-semibold text-white">1. What We Store</h2>
          <p className="text-sm leading-relaxed text-slate-300">
            When you sign in or link an account, we store your Google Sign-In profile info (email,
            display name, Firebase UID), user-linked handles (YouTube, Discord, Twitch, Kick),
            public Critical Ops game stats and match history fetched via the Critical Ops Public
            API, optional Discord or Telegram webhook URLs and browser push subscriptions, and
            anonymous daily active user counts.
          </p>
        </section>

        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-2">
          <h2 className="font-display text-xl font-semibold text-white">2. How We Use It</h2>
          <p className="text-sm leading-relaxed text-slate-300">
            Your data is used strictly to power CopsHub player profiles, leaderboards, squads,
            match alerts, and streamer overlays. We never sell or rent user data to third parties.
          </p>
        </section>

        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-2">
          <h2 className="font-display text-xl font-semibold text-white">
            3. Your Controls &amp; Data Deletion
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            You can hide your profile from community leaderboards, disconnect alert channels,
            export your history (CSV/JSON), or permanently delete your tracked data at any time
            from{' '}
            <Link to="/account" className="text-amber-400 hover:underline">
              /account
            </Link>
            . You can also request manual removal via Katsura&apos;s Discord at{' '}
            <a
              href={KATSURA_DISCORD}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-amber-400 hover:underline"
            >
              discord.gg/7BSqyR4rr
              <ExternalLink className="h-3 w-3" />
            </a>
            .
          </p>
        </section>

        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-2">
          <h2 className="font-display text-xl font-semibold text-white">
            4. Cookies &amp; Local Storage
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            Cookies and browser local storage are used only for authentication sessions, language
            preference, recent player searches, and UI state (such as dismissed banners).
          </p>
        </section>

        <section className="rounded-xl border border-white/[0.08] bg-[#121720] p-6 space-y-2">
          <h2 className="font-display text-xl font-semibold text-white">
            5. Analytics &amp; Session Heatmaps
          </h2>
          <p className="text-sm leading-relaxed text-slate-300">
            When enabled, CopsHub uses Google Analytics and Microsoft Clarity on public pages to
            understand aggregated traffic, click heatmaps, and UI usability. Sensitive fields
            (webhook URLs, private room codes, and overlay/bot tokens) are masked, analytics are
            never loaded on OBS overlays, embeds, or admin pages, and no personal data is sold.
          </p>
        </section>
      </div>
    </div>
  );
}
