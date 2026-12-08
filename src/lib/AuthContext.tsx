import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { auth, googleAuthProvider } from './firebase';

export interface AccountUser {
  uid: string;
  email: string;
  displayName: string;
  youtubeHandle: string | null;
  discordHandle: string | null;
  points: number;
  isAdmin: boolean;
}

export interface RegisteredPlayerRecord {
  id: number;
  copsUserId: number;
  ownerUid: string | null;
  username: string;
  clanTag: string | null;
  clanName: string | null;
  regionTag: string;
  consentGiven: boolean;
  isHidden: boolean;
  isStreamer: boolean;
  isVerified: boolean;
  verifiedMethod: string | null;
  verifiedAt: string | null;
  syncPriority: string;
  currentRank: number;
  highestRank: number;
  currentMmr: number;
  globalPosition: number;
  playerLevel: number;
  currentSeasonNumber: number;
  rankedWins: number;
  rankedLosses: number;
  rankedKills: number;
  rankedDeaths: number;
  rankedAssists: number;
  totalHeadshots: number;
  totalWeaponKills: number;
  bestWeaponName: string | null;
  possibleGap: boolean;
  openToInvites: boolean;
  lastMatchAt: number | null;
  lastSyncedAt: string | null;
}

interface AuthContextValue {
  firebaseUser: User | null;
  account: AccountUser | null;
  myPlayers: RegisteredPlayerRecord[];
  authLoading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
  refreshAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [account, setAccount] = useState<AccountUser | null>(null);
  const [myPlayers, setMyPlayers] = useState<RegisteredPlayerRecord[]>([]);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const getIdToken = useCallback(async (): Promise<string | null> => {
    const current = auth.currentUser;
    if (!current) return null;
    try {
      return await current.getIdToken();
    } catch {
      return null;
    }
  }, []);

  const refreshAccount = useCallback(async () => {
    const current = auth.currentUser;
    if (!current) {
      setAccount(null);
      setMyPlayers([]);
      return;
    }
    try {
      const token = await current.getIdToken();
      const res = await fetch('/api/me', {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        user?: AccountUser | null;
        registeredPlayers?: RegisteredPlayerRecord[];
      };
      setAccount(data.user ?? null);
      setMyPlayers(data.registeredPlayers ?? []);
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        await refreshAccount();
      } else {
        setAccount(null);
        setMyPlayers([]);
      }
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, [refreshAccount]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
      await refreshAccount();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to complete Google sign-in.';
      setAuthError(message);
    }
  }, [refreshAccount]);

  const signOut = useCallback(async () => {
    setAuthError(null);
    await firebaseSignOut(auth);
    setAccount(null);
    setMyPlayers([]);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        account,
        myPlayers,
        authLoading,
        authError,
        signInWithGoogle,
        signOut,
        getIdToken,
        refreshAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
