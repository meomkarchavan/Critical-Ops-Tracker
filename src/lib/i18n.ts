import { createContext, useContext } from 'react';
import { ar } from './locales/ar.ts';
import { en, type LocaleDictionary, type TranslationKey } from './locales/en.ts';
import { es } from './locales/es.ts';
import { hinglish } from './locales/hinglish.ts';
import { id } from './locales/id.ts';

export type UiLang = 'en' | 'hinglish' | 'id' | 'ar' | 'es';

export interface LocaleMeta {
  code: UiLang;
  label: string;
  shortLabel: string;
  dir: 'ltr' | 'rtl';
  htmlLang: string;
}

export const SUPPORTED_LOCALES: LocaleMeta[] = [
  { code: 'en', label: 'English', shortLabel: 'EN', dir: 'ltr', htmlLang: 'en' },
  { code: 'hinglish', label: 'Hinglish', shortLabel: 'HI-EN', dir: 'ltr', htmlLang: 'hi-Latn' },
  { code: 'id', label: 'Bahasa Indonesia', shortLabel: 'ID', dir: 'ltr', htmlLang: 'id' },
  { code: 'ar', label: 'العربية', shortLabel: 'AR', dir: 'rtl', htmlLang: 'ar' },
  { code: 'es', label: 'Español', shortLabel: 'ES', dir: 'ltr', htmlLang: 'es' },
];

const DICTIONARIES: Record<UiLang, LocaleDictionary> = {
  en,
  hinglish,
  id,
  ar,
  es,
};

export function normalizeUiLang(raw: unknown): UiLang {
  if (raw === 'hi') return 'hinglish';
  if (raw === 'en' || raw === 'hinglish' || raw === 'id' || raw === 'ar' || raw === 'es') {
    return raw;
  }
  return 'en';
}

export function getLocaleMeta(lang: UiLang): LocaleMeta {
  return SUPPORTED_LOCALES.find((l) => l.code === lang) ?? SUPPORTED_LOCALES[0];
}

export function applyDocumentLocale(lang: UiLang, doc: Document | null = typeof document !== 'undefined' ? document : null): LocaleMeta {
  const meta = getLocaleMeta(lang);
  if (doc?.documentElement) {
    doc.documentElement.dir = meta.dir;
    doc.documentElement.lang = meta.htmlLang;
  }
  return meta;
}

export function translate(
  lang: UiLang,
  key: string,
  vars?: Record<string, string | number>
): string {
  const dict = DICTIONARIES[lang] ?? DICTIONARIES.en;
  const template =
    dict[key as TranslationKey] ?? DICTIONARIES.en[key as TranslationKey] ?? key;

  if (!vars) return template;
  return template.replace(/\{\{(\w+)\}\}/g, (_, varName: string) =>
    vars[varName] !== undefined ? String(vars[varName]) : `{{${varName}}}`
  );
}

/** Backwards-compatible helper used across components */
export function t(
  lang: UiLang,
  key: string,
  vars?: Record<string, string | number>
): string {
  return translate(lang, key, vars);
}

export interface I18nContextValue {
  lang: UiLang;
  dir: 'ltr' | 'rtl';
  setLang: (next: UiLang) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

export const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  dir: 'ltr',
  setLang: () => undefined,
  t: (key, vars) => translate('en', key, vars),
});

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
