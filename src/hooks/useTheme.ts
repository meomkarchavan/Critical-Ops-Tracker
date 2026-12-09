import { useCallback, useSyncExternalStore } from 'react';

export type Theme = 'dark' | 'light';

export const LIGHT_THEME_ENABLED =
  import.meta.env.VITE_ENABLE_LIGHT_THEME !== 'false';

const STORAGE_KEY = 'copshub-theme';
const listeners = new Set<() => void>();

function getThemeSnapshot(): Theme {
  if (!LIGHT_THEME_ENABLED || typeof document === 'undefined') return 'dark';
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

function getServerSnapshot(): Theme {
  return 'dark';
}

function applyThemeToDom(theme: Theme): void {
  if (typeof document === 'undefined') return;
  const resolved: Theme = LIGHT_THEME_ENABLED ? theme : 'dark';
  document.documentElement.dataset.theme = resolved;
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute('content', resolved === 'dark' ? '#111113' : '#ededed');
  }
}

function emitChange(): void {
  for (const listener of listeners) {
    listener();
  }
}

function handleStorageEvent(event: StorageEvent): void {
  if (event.key !== STORAGE_KEY) return;
  const next: Theme =
    LIGHT_THEME_ENABLED && event.newValue === 'light' ? 'light' : 'dark';
  applyThemeToDom(next);
  emitChange();
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0 && typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorageEvent);
  }
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorageEvent);
    }
  };
}

export function setTheme(next: Theme): void {
  const resolved: Theme = LIGHT_THEME_ENABLED ? next : 'dark';
  applyThemeToDom(resolved);
  if (LIGHT_THEME_ENABLED) {
    try {
      localStorage.setItem(STORAGE_KEY, resolved);
    } catch {
      // Ignore storage write errors (e.g. private browsing / sandboxed iframes)
    }
  }
  emitChange();
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getThemeSnapshot, getServerSnapshot);

  const toggleTheme = useCallback(() => {
    if (!LIGHT_THEME_ENABLED) return;
    const current = getThemeSnapshot();
    setTheme(current === 'dark' ? 'light' : 'dark');
  }, []);

  return {
    theme,
    setTheme,
    toggleTheme,
    lightThemeEnabled: LIGHT_THEME_ENABLED,
  };
}
