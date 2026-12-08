export type UiLang = 'en' | 'hi';

const DICTIONARY: Record<UiLang, Record<string, string>> = {
  en: {
    nav_overview: 'Overview',
    nav_profile: 'Player Stats',
    nav_community: 'Community',
    nav_leaderboards: 'Leaderboards',
    nav_live: 'Live',
    nav_streamer: 'Streamer Studio',
    nav_compare: 'Compare',
    nav_rooms: 'Custom Rooms',
    nav_account: 'Account & IGN',
    sign_in: 'Sign In',
    sign_out: 'Sign Out',
    community_title: 'Community Hub & Match Archive',
    community_subtitle:
      'Opt-in player tracking that preserves match history across game updates, ranks community players, and powers scrim discovery.',
    register_ign: 'Register Your IGN',
    hall_of_fame: 'Hall of Fame',
    lfg_board: 'Scrim Finder & LFG',
    ban_checker: 'Account Standing Checker',
    streamer_title: 'Streamer Studio & OBS Tools',
    streamer_subtitle:
      'Live browser-source overlay, automatic YouTube VOD chapters, viewer match predictions, and cached chat bot commands.',
  },
  hi: {
    nav_overview: 'ओवरव्यू',
    nav_profile: 'प्लेयर स्टैट्स',
    nav_community: 'कम्युनिटी हब',
    nav_leaderboards: 'लीडरबोर्ड',
    nav_live: 'लाइव स्ट्रीमर्स',
    nav_streamer: 'स्ट्रीमर स्टूडियो',
    nav_compare: 'तुलना',
    nav_rooms: 'कस्टम रूम्स',
    nav_account: 'अकाउंट और IGN',
    sign_in: 'साइन इन',
    sign_out: 'साइन आउट',
    community_title: 'कम्युनिटी हब और मैच आर्काइव',
    community_subtitle:
      'अपना IGN रजिस्टर करें ताकि गेम अपडेट के बाद भी मैच हिस्ट्री सेव रहे, कम्युनिटी रैंकिंग दिखे और स्क्वाड मिल सके।',
    register_ign: 'अपना IGN रजिस्टर करें',
    hall_of_fame: 'हॉल ऑफ़ फ़ेम',
    lfg_board: 'स्क्रिम और स्क्वाड बोर्ड (LFG)',
    ban_checker: 'अकाउंट बैन चेकर',
    streamer_title: 'स्ट्रीमर स्टूडियो और OBS ओवरले',
    streamer_subtitle:
      'लाइव OBS ओवरले URL, ऑटो YouTube चैप्टर्स, व्यूअर प्रेडिक्शन्स और कैश्ड चैट बॉट कमांड्स।',
  },
};

export function t(lang: UiLang, key: string): string {
  return DICTIONARY[lang][key] ?? DICTIONARY.en[key] ?? key;
}
