import fs from 'fs';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

function resolveProjectId(): string | undefined {
  if (process.env.FIREBASE_PROJECT_ID?.trim()) return process.env.FIREBASE_PROJECT_ID.trim();
  if (process.env.VITE_FIREBASE_PROJECT_ID?.trim()) return process.env.VITE_FIREBASE_PROJECT_ID.trim();
  const localConfigUrl = new URL('../../firebase-applet-config.json', import.meta.url);
  if (fs.existsSync(localConfigUrl)) {
    const parsed = JSON.parse(fs.readFileSync(localConfigUrl, 'utf-8')) as { projectId?: string };
    if (parsed.projectId) return parsed.projectId;
  }
  return undefined;
}

if (!getApps().length) {
  initializeApp({
    projectId: resolveProjectId(),
  });
}

export const adminAuth = getAuth();
