import { getApp } from 'firebase/app';

export type AnalyticsEventName =
  | 'player_search'
  | 'ign_verified'
  | 'squad_created'
  | 'overlay_copied'
  | 'queue_joined';

type AnalyticsInstance = import('firebase/analytics').Analytics;

let initialized = false;
let gaAnalyticsPromise: Promise<AnalyticsInstance | null> | null = null;

function isExcludedPath(pathname: string): boolean {
  return (
    pathname === '/overlay' ||
    pathname.startsWith('/overlay/') ||
    pathname === '/embed' ||
    pathname.startsWith('/embed/') ||
    pathname === '/admin' ||
    pathname.startsWith('/admin/')
  );
}

function isLocalhost(): boolean {
  if (typeof window === 'undefined') return true;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0';
}

function getClarityId(): string {
  const runtime =
    typeof window !== 'undefined'
      ? (window as unknown as { __ANALYTICS_CONFIG__?: { clarityId?: string } }).__ANALYTICS_CONFIG__
          ?.clarityId
      : undefined;
  return (import.meta.env.VITE_CLARITY_ID || runtime || '').trim();
}

function getGaMeasurementId(): string {
  const w =
    typeof window !== 'undefined'
      ? (window as unknown as {
          __ANALYTICS_CONFIG__?: { gaMeasurementId?: string };
          __FIREBASE_CONFIG__?: { measurementId?: string };
        })
      : undefined;
  return (
    import.meta.env.VITE_GA_MEASUREMENT_ID ||
    w?.__ANALYTICS_CONFIG__?.gaMeasurementId ||
    w?.__FIREBASE_CONFIG__?.measurementId ||
    ''
  ).trim();
}

function injectClarity(clarityId: string): void {
  if (typeof document === 'undefined' || !clarityId) return;
  if (document.querySelector('script[data-clarity-script="true"]')) return;
  try {
    const w = window as unknown as Record<string, unknown>;
    if (!w.clarity) {
      const fn = function (...args: unknown[]) {
        ((fn as unknown as { q: unknown[] }).q = (fn as unknown as { q: unknown[] }).q || []).push(
          args
        );
      };
      w.clarity = fn;
    }
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.clarity.ms/tag/${encodeURIComponent(clarityId)}`;
    script.dataset.clarityScript = 'true';
    script.onerror = () => {
      // Fail silently if blocked by ad-blocker or network policy
    };
    document.head.appendChild(script);
  } catch {
    // Fail silently
  }
}

async function getOrInitGa(): Promise<AnalyticsInstance | null> {
  if (typeof window === 'undefined') return null;
  if (isExcludedPath(window.location.pathname)) return null;
  const measurementId = getGaMeasurementId();
  if (!measurementId) return null;

  if (!gaAnalyticsPromise) {
    gaAnalyticsPromise = (async () => {
      try {
        const { getAnalytics, isSupported } = await import('firebase/analytics');
        const supported = await isSupported();
        if (!supported) return null;
        return getAnalytics(getApp());
      } catch {
        return null;
      }
    })();
  }
  return gaAnalyticsPromise;
}

export function initAnalytics(): void {
  if (typeof window === 'undefined') return;
  if (isExcludedPath(window.location.pathname)) return;
  if (initialized) return;
  initialized = true;

  const clarityId = getClarityId();
  if (clarityId && !isLocalhost()) {
    injectClarity(clarityId);
  }

  void getOrInitGa();
}

export function trackPageView(path: string, title?: string): void {
  if (typeof window === 'undefined') return;
  if (isExcludedPath(path)) return;

  void (async () => {
    try {
      const analytics = await getOrInitGa();
      if (!analytics) return;
      const { logEvent } = await import('firebase/analytics');
      logEvent(analytics, 'page_view', {
        page_path: path,
        page_title: title ?? document.title,
      });
    } catch {
      // Fail silently
    }
  })();
}

export function trackEvent(
  name: AnalyticsEventName,
  params?: Record<string, string | number | boolean>
): void {
  if (typeof window === 'undefined') return;
  if (isExcludedPath(window.location.pathname)) return;

  void (async () => {
    try {
      const analytics = await getOrInitGa();
      if (!analytics) return;
      const { logEvent } = await import('firebase/analytics');
      logEvent(analytics, name, params);
    } catch {
      // Fail silently
    }
  })();
}
