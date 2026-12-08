export const en = {
  // Primary Navigation & Mobile Bar
  nav_overview: 'Overview',
  nav_home: 'Home',
  nav_profile: 'Player Stats',
  nav_community: 'Community',
  nav_leaderboards: 'Leaderboards',
  nav_rankings: 'Rankings',
  nav_live: 'Live',
  nav_tools: 'Tools',
  nav_streamer: 'Streamer Studio',
  nav_become_streamer: 'Become a Streamer',
  nav_compare: 'Compare Players',
  nav_rooms: 'Server Status',
  nav_standing: 'Account Standing',
  nav_meta: 'Meta & Queue Heatmap',
  nav_tournaments: 'Tournaments',
  nav_developers: 'API & Embeds',
  nav_account: 'Account & IGN',
  nav_my_squads: 'My Squads',
  nav_admin: 'Ops Admin',
  nav_search_placeholder: 'Search IGN or ID...',
  nav_recent_searches: 'Recent Searches',
  nav_alerts: 'Alerts & Followed Players',
  nav_language: 'Language',
  sign_in: 'Sign In',
  sign_out: 'Sign Out',

  // Footer
  footer_tagline: 'C-Ops Tracker · Community stats hub & streamer toolkit powered by the Critical Ops Public API v2.',
  footer_servers: 'Server Status',
  footer_developers: 'Developers & Embeds',

  // Overview / Home
  home_hero_title: 'Critical Ops Stats, Ratings & Live Arena',
  home_hero_subtitle: 'Look up any player, track seasonal MMR, scout clans, watch live creators, and compete in community brackets.',
  home_search_cta: 'Track Player',

  // Player Profile Header & 4 Tabs
  profile_tab_overview: 'Overview',
  profile_tab_matches: 'Matches',
  profile_tab_arsenal: 'Arsenal',
  profile_tab_goals: 'Goals & Quests',
  profile_matches_title: 'Match History',
  profile_matches_subtitle: 'Click any match to open the shareable Coalition vs. Breach scoreboard & C-Ops Rating breakdown',
  profile_export_csv: 'Export CSV',
  profile_export_json: 'Export JSON',
  profile_follow_alerts: 'Follow Alerts',
  profile_following: 'Following',
  profile_compare: 'Compare',

  // Match Detail
  match_scoreboard: 'Match Scoreboard',
  match_share_vault: 'Share to Replay Vault',
  match_attach_clip: 'Attach Clip',

  // Leaderboards
  lb_title: 'Leaderboards & Standings',
  lb_subtitle: 'Official Critical Ops seasonal rankings, verified community risers, all-time archive records, and Clan vs. Clan standings.',
  lb_global: 'Global Ranked',
  lb_community: 'Community',
  lb_clans: 'Clans',
  lb_meta: 'Meta & Heatmap',
  lb_seasons: 'Season Recaps',
  hall_of_fame: 'Hall of Fame',

  // Community Hub & Tabs
  community_title: 'Community Hub & Match Archive',
  community_subtitle: 'Opt-in player tracking that preserves match history across game updates, ranks community players, and powers scrim discovery.',
  community_tab_squads: 'Squads',
  community_tab_lfg: 'Scrims & LFG',
  community_tab_predictions: 'Predictions',
  community_tab_shop: 'Points Shop',
  community_tab_challenges: 'Challenges',
  community_tab_vault: 'Replay Vault',
  register_ign: 'Register Your IGN',
  lfg_board: 'Scrim Finder & LFG',
  ban_checker: 'Account Standing Checker',

  // Live Showcase & Streamer Studio
  live_title: 'Live Critical Ops Creators',
  live_subtitle: 'Watch verified streamers with live MMR cards, viewer queues, and stream predictions.',
  streamer_title: 'Streamer Studio & OBS Tools',
  streamer_subtitle: 'Live browser-source overlay, automatic YouTube VOD chapters, viewer match predictions, and cached chat bot commands.',

  // Meta, Clans, Tournaments
  meta_title: 'Queue Heatmap & Meta Trends',
  meta_subtitle: '24-hour regional ranked activity plus 8-week map balance and weapon kill share.',
  clan_scouting_title: 'Pre-Scrim Scouting Report',
  tournaments_title: 'Community Tournaments',
  tournaments_subtitle: 'MMR-seeded single-elimination brackets with Match ID roster verification and Pick\'em rewards.',

  // Account & Push
  account_title: 'Account Settings & Verification',
  account_alert_channels: 'Alert Delivery Channels',
  account_push_title: 'Browser / Phone Push Alerts',
  account_push_enable: 'Enable Push',
  account_push_disable: 'Disable Push',
  account_export_data: 'Export Archive',

  // PWA Install Prompt
  pwa_install_title: 'Install C-Ops Tracker App',
  pwa_install_desc: 'Fast home-screen launch & instant rank-up push alerts.',
  pwa_install_btn: 'Install App',
  pwa_offline: 'Offline Mode — Showing cached content.',
} as const;

export type TranslationKey = keyof typeof en;
export type LocaleDictionary = Partial<Record<TranslationKey, string>>;
