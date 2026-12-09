import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useI18n } from '../lib/i18n';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY = 'cops_tracker_pwa_dismissed_v1';

export function PWAInstallBanner() {
  const { t } = useI18n();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore
    }
  };

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
    }
  };

  const showPromptBar = !isInstalled && !dismissed && (Boolean(deferredPrompt) || isIOS);

  return (
    <>
      {!isOnline && (
        <div
          role="status"
          className="pebble-card fixed bottom-20 left-4 z-50 flex items-center gap-2 rounded-row bg-surface px-3 py-2 text-xs font-medium text-accent-text shadow-[0_8px_24px_rgba(0,0,0,0.24)] md:bottom-4"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>{t('pwa_offline')}</span>
        </div>
      )}

      {showPromptBar && (
        <div
          role="status"
          aria-live="polite"
          className="pebble-card fixed bottom-20 right-4 z-40 w-[calc(100%-2rem)] max-w-xs rounded-card bg-surface p-3 shadow-[0_12px_32px_rgba(0,0,0,0.28)] md:bottom-5"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-inset text-accent-text">
                <Smartphone className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-ink">
                  {t('pwa_install_title')}
                </p>
                <p className="truncate text-[11px] text-ink-2">{t('pwa_install_desc')}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {deferredPrompt ? (
                <button
                  type="button"
                  onClick={handleInstall}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-accent-btn px-3 py-1.5 text-xs font-medium text-accent-btn-fg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t('pwa_install_btn')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-accent-btn px-3 py-1.5 text-xs font-medium text-accent-btn-fg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t('pwa_install_btn')}
                </button>
              )}
              <button
                type="button"
                onClick={handleDismiss}
                aria-label="Dismiss install prompt"
                className="cursor-pointer rounded-full p-1.5 text-ink-2 hover:bg-inset hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="pebble-card w-full max-w-sm space-y-3 rounded-card bg-surface p-5 shadow-[0_16px_40px_rgba(0,0,0,0.4)]">
            <h3 className="font-display text-xl font-bold text-ink">Install on iPhone / iPad</h3>
            <p className="text-xs leading-relaxed text-ink-2">
              1. Tap the <strong className="text-ink">Share</strong> button in Safari&apos;s toolbar.
              <br />
              2. Scroll down and tap <strong className="text-ink">Add to Home Screen</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full cursor-pointer rounded-full bg-accent-btn py-2 text-xs font-medium text-accent-btn-fg transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
