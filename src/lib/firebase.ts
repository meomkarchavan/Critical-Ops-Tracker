import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';

type FirebaseWebConfig = {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  measurementId?: string;
};

const runtimeConfig =
  (typeof window !== 'undefined'
    ? (window as unknown as { __FIREBASE_CONFIG__?: FirebaseWebConfig }).__FIREBASE_CONFIG__
    : undefined) ?? {};

const firebaseConfig: FirebaseWebConfig = {
  apiKey: runtimeConfig.apiKey || import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: runtimeConfig.authDomain || import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: runtimeConfig.projectId || import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: runtimeConfig.storageBucket || import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId:
    runtimeConfig.messagingSenderId || import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: runtimeConfig.appId || import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: runtimeConfig.measurementId || import.meta.env.VITE_GA_MEASUREMENT_ID,
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
