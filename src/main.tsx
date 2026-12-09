import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Stale-chunk safety: reload once per 60s window if Vite fails to preload a dynamic chunk
const PRELOAD_RELOAD_KEY = 'copshub-preload-reloaded-at';
const PRELOAD_COOLDOWN_MS = 60_000;

window.setTimeout(() => {
  try {
    sessionStorage.removeItem(PRELOAD_RELOAD_KEY);
  } catch {
    // Ignore storage errors
  }
}, 30_000);

window.addEventListener('vite:preloadError', (event) => {
  const now = Date.now();
  try {
    const raw = sessionStorage.getItem(PRELOAD_RELOAD_KEY);
    const last = raw ? Number(raw) : 0;
    if (Number.isFinite(last) && last > 0 && now - last < PRELOAD_COOLDOWN_MS) {
      return;
    }
    sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(now));
  } catch {
    // Ignore storage errors and still attempt reload
  }
  event.preventDefault();
  window.location.reload();
});

// Register PWA Service Worker cleanly in supporting browsers
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Non-fatal in restricted or unsupported iframe sandboxes
    });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
