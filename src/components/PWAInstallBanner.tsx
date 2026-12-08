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
          className="fixed bottom-16 left-4 z-50 flex items-center gap-2 rounded-lg border border-amber-500/40 bg-[#121720] px-3 py-2 text-xs font-medium text-amber-300 shadow-xl md:bottom-4"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>{t('pwa_offline')}</span>
        </div>
      )}

      {showPromptBar && (
        <div className="border-b border-amber-500/20 bg-[#121720] px-4 py-2.5 md:hidden">
          <div className="mx-auto flex max-w-[1360px] items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <Smartphone className="h-4 w-4 shrink-0 text-amber-400" />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">
                  {t('pwa_install_title')}
                </p>
                <p className="truncate text-[11px] text-slate-400">{t('pwa_install_desc')}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {deferredPrompt ? (
                <button
                  type="button"
                  onClick={handleInstall}
                  className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t('pwa_install_btn')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(true)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t('pwa_install_btn')}
                </button>
              )}
              <button
                type="button"
                onClick={handleDismiss}
                aria-label="Dismiss install prompt"
                className="rounded-md p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-xl border border-white/10 bg-[#121720] p-5 space-y-3 shadow-2xl">
            <h3 className="font-display text-xl font-bold text-white">Install on iPhone / iPad</h3>
            <p className="text-xs leading-relaxed text-slate-300">
              1. Tap the <strong className="text-white">Share</strong> button in Safari&apos;s toolbar.
              <br />
              2. Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full rounded-md bg-amber-500 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-amber-400 cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
