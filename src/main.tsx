import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Stale-chunk safety: reload once if Vite fails to preload a dynamic chunk after deployment
const PRELOAD_RELOAD_KEY = 'copshub-preload-reloaded';
window.addEventListener('vite:preloadError', (event) => {
  try {
    if (sessionStorage.getItem(PRELOAD_RELOAD_KEY) === '1') {
      return;
    }
    sessionStorage.setItem(PRELOAD_RELOAD_KEY, '1');
  } catch {
    // Ignore storage errors and still attempt a single reload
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
