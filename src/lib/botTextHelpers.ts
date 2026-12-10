export type BotChatPlatform = 'youtube' | 'twitch' | 'kick';
export type BotServiceType = 'nightbot' | 'streamelements' | 'botrix' | 'streamlabs' | 'raw';

export const YOUTUBE_BOT_MAX_CHARS = 195;
export const DEFAULT_BOT_MAX_CHARS = 350;

export function getBotMaxChars(platform?: string | null): number {
  return platform?.trim().toLowerCase() === 'youtube'
    ? YOUTUBE_BOT_MAX_CHARS
    : DEFAULT_BOT_MAX_CHARS;
}

/**
 * Normalizes any chat bot response into a single-line, injection-safe plain-text
 * string capped at 195 chars for YouTube Live and 350 chars for Twitch/Kick/other.
 */
export function sanitizeBotTextReply(raw: string, platform?: string | null): string {
  const maxChars = getBotMaxChars(platform);

  // 1. Replace newlines, tabs, and ASCII control characters with spaces and collapse whitespace
  let clean = String(raw ?? '')
    .replace(/[\r\n\t\x00-\x1F\x7F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // 2. Strip any leading '/' or '.' (prevents Twitch/YouTube/Kick slash-command injection like /ban, .timeout)
  while (clean.length > 0 && (clean.startsWith('/') || clean.startsWith('.'))) {
    clean = clean.replace(/^[/.]+/, '').trimStart();
  }

  if (!clean) {
    return 'No data available right now.';
  }

  // 3. Enforce strict character cap
  if (clean.length <= maxChars) {
    return clean;
  }

  const truncated = clean.slice(0, maxChars - 1).trimEnd();
  return `${truncated}…`;
}

/**
 * Masks any `token=...` query parameter so streamers never leak their overlay/bot token on screen.
 */
export function maskBotTokenInText(text: string): string {
  return text.replace(/([?&]token=)[^&\s)}]+/gi, '$1••••••');
}

export interface BotSetupCommandSpec {
  cmd: string; // e.g. '!rank'
  apiCmd: string; // e.g. 'rank'
  description: string;
  acceptsQuery: boolean;
  acceptsUser: boolean;
  sampleQuery?: string;
}

export const BOT_SETUP_COMMANDS: BotSetupCommandSpec[] = [
  {
    cmd: '!rank',
    apiCmd: 'rank',
    description: 'Your current rank, MMR & W-L (or any searched player)',
    acceptsQuery: true,
    acceptsUser: false,
  },
  {
    cmd: '!kd',
    apiCmd: 'kd',
    description: 'Season K/D ratio, kills/deaths, headshot % & best weapon',
    acceptsQuery: true,
    acceptsUser: false,
  },
  {
    cmd: '!stats',
    apiCmd: 'stats',
    description: 'Season K/D, Win Rate, Kills/Deaths & MMR',
    acceptsQuery: true,
    acceptsUser: false,
  },
  {
    cmd: '!weapon',
    apiCmd: 'weapon',
    description: 'Top weapon, total kills & headshot %',
    acceptsQuery: true,
    acceptsUser: false,
  },
  {
    cmd: '!lastmatch',
    apiCmd: 'lastmatch',
    description: 'Most recent match score, map, K/D/A & damage',
    acceptsQuery: true,
    acceptsUser: false,
  },
  {
    cmd: '!session',
    apiCmd: 'session',
    description: 'Live stream session W-L, K/D, kills & MMR delta',
    acceptsQuery: true,
    acceptsUser: false,
  },
  {
    cmd: '!join',
    apiCmd: 'join',
    description: 'Verified viewers join your Viewer Queue directly from chat',
    acceptsQuery: false,
    acceptsUser: true,
  },
  {
    cmd: '!queue',
    apiCmd: 'queue',
    description: 'Shows queue status, Now Playing & Up Next list',
    acceptsQuery: false,
    acceptsUser: false,
  },
  {
    cmd: '!shop',
    apiCmd: 'shop',
    description: 'Lists your active Points Shop rewards',
    acceptsQuery: false,
    acceptsUser: false,
  },
  {
    cmd: '!challenge',
    apiCmd: 'challenge',
    description: 'Shows your active Beat the Streamer challenge & leader',
    acceptsQuery: false,
    acceptsUser: false,
  },
  {
    cmd: '!marathon',
    apiCmd: 'marathon',
    description: 'Weapon Marathon / Race live target progress',
    acceptsQuery: false,
    acceptsUser: false,
  },
  {
    cmd: '!duel',
    apiCmd: 'duel',
    description: 'Active Live Duel score & viewer wager split',
    acceptsQuery: false,
    acceptsUser: false,
  },
  {
    cmd: '!deathcount',
    apiCmd: 'deathcount',
    description: 'Death-Tax debt or Gauntlet win streak counter',
    acceptsQuery: false,
    acceptsUser: false,
  },
  {
    cmd: '!hype',
    apiCmd: 'hype',
    description: 'Boosts your live Hype Meter overlay from chat',
    acceptsQuery: false,
    acceptsUser: true,
  },
];

export function buildBotEndpointUrl(params: {
  origin: string;
  streamerId: number;
  token: string;
  apiCmd: string;
  platform: BotChatPlatform;
  scope?: 'ranked' | 'all';
  queryPlaceholder?: string;
  userPlaceholder?: string;
}): string {
  const baseOrigin = params.origin.replace(/\/+$/, '');
  const parts: string[] = [
    `streamer=${encodeURIComponent(String(params.streamerId))}`,
    `token=${encodeURIComponent(params.token)}`,
    `cmd=${encodeURIComponent(params.apiCmd)}`,
    `platform=${encodeURIComponent(params.platform)}`,
  ];
  if (params.scope && params.scope !== 'ranked') {
    parts.push(`scope=${encodeURIComponent(params.scope)}`);
  }
  if (params.queryPlaceholder) {
    parts.push(`q=${params.queryPlaceholder}`);
  }
  if (params.userPlaceholder) {
    parts.push(`user=${params.userPlaceholder}`);
  }
  return `${baseOrigin}/api/bot/text?${parts.join('&')}`;
}

export function buildBotMacro(params: {
  service: BotServiceType;
  origin: string;
  streamerId: number;
  token: string;
  spec: BotSetupCommandSpec;
  platform: BotChatPlatform;
  scope?: 'ranked' | 'all';
}): string {
  const { service, spec } = params;

  if (service === 'nightbot') {
    const url = buildBotEndpointUrl({
      origin: params.origin,
      streamerId: params.streamerId,
      token: params.token,
      apiCmd: spec.apiCmd,
      platform: params.platform,
      scope: params.scope,
      queryPlaceholder: spec.acceptsQuery ? '$(querystring)' : undefined,
      userPlaceholder: spec.acceptsUser ? '$(user)' : undefined,
    });
    return `$(urlfetch ${url})`;
  }

  if (service === 'streamelements') {
    const url = buildBotEndpointUrl({
      origin: params.origin,
      streamerId: params.streamerId,
      token: params.token,
      apiCmd: spec.apiCmd,
      platform: params.platform,
      scope: params.scope,
      queryPlaceholder: spec.acceptsQuery ? '${queryescape ${1:}}' : undefined,
      userPlaceholder: spec.acceptsUser ? '${user}' : undefined,
    });
    return `\${customapi.${url}}`;
  }

  if (service === 'botrix') {
    const url = buildBotEndpointUrl({
      origin: params.origin,
      streamerId: params.streamerId,
      token: params.token,
      apiCmd: spec.apiCmd,
      platform: params.platform,
      scope: params.scope,
      queryPlaceholder: spec.acceptsQuery ? '$(query)' : undefined,
      userPlaceholder: spec.acceptsUser ? '$(sender)' : undefined,
    });
    return `$(fetch ${url})`;
  }

  if (service === 'streamlabs') {
    const url = buildBotEndpointUrl({
      origin: params.origin,
      streamerId: params.streamerId,
      token: params.token,
      apiCmd: spec.apiCmd,
      platform: params.platform,
      scope: params.scope,
      queryPlaceholder: spec.acceptsQuery ? '$msg' : undefined,
      userPlaceholder: spec.acceptsUser ? '$username' : undefined,
    });
    return `$readapi(${url})`;
  }

  // Raw URL
  return buildBotEndpointUrl({
    origin: params.origin,
    streamerId: params.streamerId,
    token: params.token,
    apiCmd: spec.apiCmd,
    platform: params.platform,
    scope: params.scope,
  });
}
