import {
 Bell,
 CheckCircle2,
 Download,
 Eye,
 EyeOff,
 Link2,
 LogOut,
 RefreshCw,
 Send,
 ShieldAlert,
 ShieldCheck,
 Smartphone,
 Trash2,
 UserCheck,
 UserMinus,
} from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/AuthContext';
import { formatNumber, getRankLabel } from '../lib/constants';
import {
 deletePlayerArchive,
 fetchMyAlertChannels,
 fetchMyClaimsAndDisputes,
 fetchMyFollows,
 fetchVapidPublicKey,
 startIgnClaimApi,
 submitOwnershipDispute,
 subscribeWebPushApi,
 syncCommunityPlayer,
 testMyAlertChannels,
 triggerPlayerHistoryDownload,
 unfollowPlayerApi,
 unsubscribeWebPushApi,
 updateMyAlertChannels,
 updateMySocials,
 updatePlayerVisibility,
 verifyIgnClaimApi,
 type FollowedPlayerItem,
 type IgnClaimItem,
 type OwnershipDisputeItem,
 type UserAlertChannelsResponse,
} from '../lib/hubApi';
import { useI18n } from '../lib/i18n';
import { RankEmblem } from './RankEmblem';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
 const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
 const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
 const rawData = window.atob(base64);
 const buffer = new ArrayBuffer(rawData.length);
 const outputArray = new Uint8Array(buffer);
 for (let i = 0; i < rawData.length; i += 1) {
 outputArray[i] = rawData.charCodeAt(i);
 }
 return outputArray;
}

interface AccountProfileViewProps {
 onSelectPlayerId: (userId: number) => void;
 onOpenAdmin?: () => void;
 onNotify: (msg: string) => void;
}

const REGIONS = [
 { code: 'IN', label: 'India (IN)' },
 { code: 'SG', label: 'Singapore / SEA (SG)' },
 { code: 'EU', label: 'Europe (EU)' },
 { code: 'NA', label: 'North America (NA)' },
 { code: 'SA', label: 'South America (SA)' },
 { code: 'ME', label: 'Middle East (ME)' },
 { code: 'AS', label: 'East Asia (AS)' },
 { code: 'OC', label: 'Oceania (OC)' },
];

export function AccountProfileView({
 onSelectPlayerId,
 onOpenAdmin,
 onNotify,
}: AccountProfileViewProps) {
 const {
   firebaseUser,
   account,
   myPlayers,
   authLoading,
   signInWithGoogle,
   signInWithEmail,
   signUpWithEmail,
   resetPassword,
   signOut,
   getIdToken,
   refreshAccount,
 } = useAuth();
 const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
 const [authEmail, setAuthEmail] = useState('');
 const [authPassword, setAuthPassword] = useState('');
 const [authDisplayName, setAuthDisplayName] = useState('');
 const [showPassword, setShowPassword] = useState(false);
 const [authBusy, setAuthBusy] = useState(false);
 const [authNotice, setAuthNotice] = useState<string | null>(null);
 const navigate = useNavigate();
 const [searchParams] = useSearchParams();
 const rawNext = searchParams.get('next');
 const nextPath =
 rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//')
 ? rawNext
 : null;
 const hasVerifiedPlayer = myPlayers.some((p) => p.isVerified);

 useEffect(() => {
 if (authLoading || !firebaseUser || !nextPath) return;
 if (nextPath.startsWith('/studio')) {
 if (hasVerifiedPlayer) {
 navigate(nextPath, { replace: true });
 }
 return;
 }
 navigate(nextPath, { replace: true });
 }, [authLoading, firebaseUser, nextPath, hasVerifiedPlayer, navigate]);
 const { t } = useI18n();
 const [activeTab, setActiveTab] = useState<'profiles' | 'alerts' | 'socials'>('profiles');

 const [ytHandle, setYtHandle] = useState('');
 const [dcHandle, setDcHandle] = useState('');
 const [socialsSaving, setSocialsSaving] = useState(false);

 const [myClaims, setMyClaims] = useState<IgnClaimItem[]>([]);
 const [myDisputes, setMyDisputes] = useState<OwnershipDisputeItem[]>([]);
 const [claimQuery, setClaimQuery] = useState('');
 const [claimRegion, setClaimRegion] = useState('IN');
 const [claimMethod, setClaimMethod] = useState<'invite_toggle' | 'play_1_match'>('invite_toggle');
 const [claimBusy, setClaimBusy] = useState(false);
 const [verifyingClaimId, setVerifyingClaimId] = useState<number | null>(null);
 const [claimFeedback, setClaimFeedback] = useState<string | null>(null);

 const [disputeQuery, setDisputeQuery] = useState('');
 const [disputeReason, setDisputeReason] = useState('Someone else registered my Critical Ops IGN');
 const [disputeProof, setDisputeProof] = useState('');
 const [disputeSubmitting, setDisputeSubmitting] = useState(false);

 const [busyPlayerId, setBusyPlayerId] = useState<number | null>(null);
 const [exportingKey, setExportingKey] = useState<string | null>(null);
 const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

 // Phase 2 & 3B: Following, Alert Channels & Web Push state
 const [follows, setFollows] = useState<FollowedPlayerItem[]>([]);
 const [channels, setChannels] = useState<UserAlertChannelsResponse['channels'] | null>(null);
 const [discordWebhookInput, setDiscordWebhookInput] = useState('');
 const [telegramChatInput, setTelegramChatInput] = useState('');
 const [whatsappInput, setWhatsappInput] = useState('');
 const [inAppEnabled, setInAppEnabled] = useState(true);
 const [channelsSaving, setChannelsSaving] = useState(false);
 const [testingChannels, setTestingChannels] = useState(false);

 const [pushSupported, setPushSupported] = useState(false);
 const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
 const [pushSubscribed, setPushSubscribed] = useState(false);
 const [pushBusy, setPushBusy] = useState(false);

 useEffect(() => {
 setYtHandle(account?.youtubeHandle ?? '');
 setDcHandle(account?.discordHandle ?? '');
 }, [account?.youtubeHandle, account?.discordHandle]);

 useEffect(() => {
 const supported =
 typeof window !== 'undefined' &&
 'serviceWorker' in navigator &&
 'PushManager' in window &&
 'Notification' in window;
 setPushSupported(supported);
 if (!supported) return;

 let active = true;
 fetchVapidPublicKey()
 .then((res) => {
 if (active && res.configured && res.publicKey) {
 setVapidPublicKey(res.publicKey);
 }
 })
 .catch(() => {});

 navigator.serviceWorker.ready
 .then((reg) => reg.pushManager.getSubscription())
 .then((sub) => {
 if (active) setPushSubscribed(Boolean(sub));
 })
 .catch(() => {});

 return () => {
 active = false;
 };
 }, []);

 const loadClaimsAndDisputes = useCallback(async () => {
 const token = await getIdToken();
 if (!token) return;
 try {
 const [res, followRes, chRes] = await Promise.all([
 fetchMyClaimsAndDisputes(token),
 fetchMyFollows(token),
 fetchMyAlertChannels(token),
 ]);
 setMyClaims(res.claims);
 setMyDisputes(res.disputes);
 setFollows(followRes.follows);
 setChannels(chRes.channels);
 setTelegramChatInput(chRes.channels.telegramChatId ?? '');
 setWhatsappInput(chRes.channels.whatsappPhone ?? '');
 setInAppEnabled(chRes.channels.inAppEnabled);
 } catch {
 // Non-fatal
 }
 }, [getIdToken]);

 useEffect(() => {
 if (firebaseUser) {
 loadClaimsAndDisputes();
 }
 }, [firebaseUser, loadClaimsAndDisputes]);

 const handleSaveAlertChannels = async (e: FormEvent) => {
 e.preventDefault();
 const token = await getIdToken();
 if (!token) return;
 setChannelsSaving(true);
 try {
 const payload: Parameters<typeof updateMyAlertChannels>[1] = {
 telegramChatId: telegramChatInput,
 whatsappPhone: whatsappInput,
 inAppEnabled,
 };
 if (discordWebhookInput.trim()) {
 payload.discordWebhookUrl = discordWebhookInput.trim();
 }
 const res = await updateMyAlertChannels(token, payload);
 setChannels(res.channels);
 setDiscordWebhookInput('');
 onNotify('Saved your alert delivery channels.');
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Unable to save alert channels.');
 } finally {
 setChannelsSaving(false);
 }
 };

 const handleClearDiscordWebhook = async () => {
 const token = await getIdToken();
 if (!token) return;
 setChannelsSaving(true);
 try {
 const res = await updateMyAlertChannels(token, { discordWebhookUrl: '' });
 setChannels(res.channels);
 onNotify('Removed saved Discord webhook.');
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Unable to remove Discord webhook.');
 } finally {
 setChannelsSaving(false);
 }
 };

 const handleGenerateTelegramCode = async () => {
 const token = await getIdToken();
 if (!token) return;
 setChannelsSaving(true);
 try {
 const res = await updateMyAlertChannels(token, { generateTelegramCode: true });
 setChannels(res.channels);
 onNotify(`Generated Telegram link code: ${res.channels.telegramLinkCode}`);
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Unable to generate code.');
 } finally {
 setChannelsSaving(false);
 }
 };

 const handleSendTestPing = async () => {
 const token = await getIdToken();
 if (!token) return;
 setTestingChannels(true);
 try {
 const { result } = await testMyAlertChannels(token);
 const parts = [
 result.inApp ? 'In-App ✓' : null,
 result.discord === true ? 'Discord ✓' : result.discord === false ? 'Discord failed' : null,
 result.telegram === true ? 'Telegram ✓' : result.telegram === false ? 'Telegram failed' : null,
 result.whatsapp === true ? 'WhatsApp ✓' : result.whatsapp === false ? 'WhatsApp failed' : null,
 ].filter(Boolean);
 onNotify(`Test ping finished: ${parts.join(' · ') || 'No channels configured'}`);
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Test ping failed.');
 } finally {
 setTestingChannels(false);
 }
 };

 const handleToggleWebPush = async () => {
 const token = await getIdToken();
 if (!token) return;
 if (!pushSupported) {
 onNotify('Web Push is not supported in this browser.');
 return;
 }
 setPushBusy(true);
 try {
 const reg = await navigator.serviceWorker.ready;
 const existing = await reg.pushManager.getSubscription();
 if (existing || pushSubscribed) {
 const endpoint = existing?.endpoint;
 if (existing) {
 await existing.unsubscribe().catch(() => {});
 }
 await unsubscribeWebPushApi(token, endpoint);
 setPushSubscribed(false);
 await loadClaimsAndDisputes();
 onNotify('Disabled browser push notifications.');
 } else {
 if (!vapidPublicKey) {
 onNotify('Server VAPID keys are not configured yet.');
 return;
 }
 const permission = await Notification.requestPermission();
 if (permission !== 'granted') {
 onNotify('Notification permission was not granted.');
 return;
 }
 const sub = await reg.pushManager.subscribe({
 userVisibleOnly: true,
 applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
 });
 const json = sub.toJSON();
 if (!sub.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
 throw new Error('Browser returned an incomplete push subscription.');
 }
 await subscribeWebPushApi(token, {
 endpoint: sub.endpoint,
 keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
 });
 setPushSubscribed(true);
 await loadClaimsAndDisputes();
 onNotify('Enabled browser & phone push alerts!');
 }
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Unable to update Web Push subscription.');
 } finally {
 setPushBusy(false);
 }
 };

 const handleExportPlayer = async (copsUserId: number, format: 'csv' | 'json') => {
 const key = `${copsUserId}:${format}`;
 setExportingKey(key);
 try {
 const token = await getIdToken();
 await triggerPlayerHistoryDownload(copsUserId, format, token);
 onNotify(`Exported match history as ${format.toUpperCase()}.`);
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Export failed.');
 } finally {
 setExportingKey(null);
 }
 };

 const handleUnfollow = async (targetId: number, username: string) => {
 const token = await getIdToken();
 if (!token) return;
 try {
 await unfollowPlayerApi(token, targetId);
 setFollows((prev) => prev.filter((f) => f.targetCopsUserId !== targetId));
 onNotify(`Unfollowed ${username}.`);
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Unable to unfollow.');
 }
 };

 const handleSaveSocials = async (e: FormEvent) => {
 e.preventDefault();
 const token = await getIdToken();
 if (!token) return;
 setSocialsSaving(true);
 try {
 await updateMySocials(token, { youtubeHandle: ytHandle, discordHandle: dcHandle });
 await refreshAccount();
 onNotify('Saved linked YouTube and Discord handles.');
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Unable to save social handles.');
 } finally {
 setSocialsSaving(false);
 }
 };

 const handleStartClaim = async (e: FormEvent) => {
 e.preventDefault();
 const token = await getIdToken();
 if (!token || !claimQuery.trim()) return;
 setClaimBusy(true);
 setClaimFeedback(null);
 try {
 const res = await startIgnClaimApi(token, {
 query: claimQuery.trim(),
 proofMethod: claimMethod,
 });
 setClaimQuery('');
 setClaimFeedback(
 `Challenge ${res.claim.challengeCode} started for ${res.claim.username}. Complete the in-game step below, then click Verify Ownership Now.`
 );
 await loadClaimsAndDisputes();
 } catch (err) {
 setClaimFeedback(err instanceof Error ? err.message : 'Unable to start IGN verification.');
 } finally {
 setClaimBusy(false);
 }
 };

 const handleVerifyClaim = async (claimId: number) => {
 const token = await getIdToken();
 if (!token) return;
 setVerifyingClaimId(claimId);
 setClaimFeedback(null);
 try {
 const res = await verifyIgnClaimApi(token, claimId, claimRegion);
 setClaimFeedback(res.message);
 await Promise.all([loadClaimsAndDisputes(), refreshAccount()]);
 if (res.verified) {
 onNotify(res.message);
 }
 } catch (err) {
 setClaimFeedback(err instanceof Error ? err.message : 'Verification check failed.');
 } finally {
 setVerifyingClaimId(null);
 }
 };

 const handleSubmitDispute = async (e: FormEvent) => {
 e.preventDefault();
 const token = await getIdToken();
 if (!token || !disputeQuery.trim() || !disputeProof.trim()) return;
 setDisputeSubmitting(true);
 try {
 await submitOwnershipDispute(token, {
 query: disputeQuery.trim(),
 reason: disputeReason.trim(),
 proofNote: disputeProof.trim(),
 });
 setDisputeQuery('');
 setDisputeProof('');
 await loadClaimsAndDisputes();
 onNotify('Ownership dispute submitted to the admin review queue.');
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Unable to submit ownership dispute.');
 } finally {
 setDisputeSubmitting(false);
 }
 };

 const handleSyncPlayer = async (copsUserId: number) => {
 const token = await getIdToken();
 if (!token) return;
 setBusyPlayerId(copsUserId);
 try {
 const res = await syncCommunityPlayer(token, copsUserId);
 await refreshAccount();
 onNotify(`Synced ${res.sync.username} · ${res.sync.newMatchesSaved} new matches archived.`);
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Sync failed.');
 } finally {
 setBusyPlayerId(null);
 }
 };

 const handleToggleVisibility = async (copsUserId: number, currentHidden: boolean) => {
 const token = await getIdToken();
 if (!token) return;
 setBusyPlayerId(copsUserId);
 try {
 await updatePlayerVisibility(token, copsUserId, !currentHidden);
 await refreshAccount();
 onNotify(
 !currentHidden
 ? 'Profile hidden from public community boards.'
 : 'Profile visible on public community boards.'
 );
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Unable to update privacy setting.');
 } finally {
 setBusyPlayerId(null);
 }
 };

 const handleDeleteArchive = async (copsUserId: number) => {
 const token = await getIdToken();
 if (!token) return;
 setBusyPlayerId(copsUserId);
 try {
 await deletePlayerArchive(token, copsUserId);
 setConfirmDeleteId(null);
 await refreshAccount();
 onNotify('Your archived snapshots, profile registration, and LFG posts have been deleted.');
 } catch (err) {
 onNotify(err instanceof Error ? err.message : 'Unable to delete archived data.');
 } finally {
 setBusyPlayerId(null);
 }
 };

 if (!firebaseUser) {
 return (
 <div className="mx-auto max-w-xl py-16">
 <div className="rounded-xl bg-surface pebble-card p-8 text-center">
 <UserCheck className="mx-auto h-10 w-10 text-accent-text" />
 <h1 className="mt-4 font-display text-3xl font-bold text-ink">
 Account & IGN Verification
 </h1>
 <p className="mt-2 text-xs leading-relaxed text-ink-2">
 Sign in with Google to claim and verify your Critical Ops IGN. Once verified, your
 match history, daily MMR snapshots, C-Ops Rating, Goals, Squads, and Viewer Queue
 access are activated automatically.
 </p>
 {nextPath?.startsWith('/studio') ? (
 <p className="mt-3 text-xs font-medium text-accent-text">
 Sign in with Google to open CopsHub Studio.
 </p>
 ) : null}
        <button
          type="button"
          onClick={signInWithGoogle}
          className="mt-5 w-full rounded-md bg-accent-btn px-5 py-2.5 text-xs font-semibold text-accent-btn-fg hover:opacity-90 cursor-pointer"
        >
          Continue with Google
        </button>

        <div className="my-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-line" />
          <span className="text-[11px] font-medium text-ink-3">or continue with email</span>
          <div className="h-px flex-1 bg-line" />
        </div>

        <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-inset p-1">
          <button
            type="button"
            onClick={() => {
              setAuthMode('signin');
              setAuthNotice(null);
            }}
            className={`rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              authMode === 'signin' ? 'bg-surface text-ink shadow-sm' : 'text-ink-2 hover:text-ink'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setAuthMode('signup');
              setAuthNotice(null);
            }}
            className={`rounded-md py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              authMode === 'signup' ? 'bg-surface text-ink shadow-sm' : 'text-ink-2 hover:text-ink'
            }`}
          >
            Create Account
          </button>
        </div>

        <form
          className="space-y-3 text-left"
          onSubmit={async (e) => {
            e.preventDefault();
            setAuthNotice(null);
            setAuthBusy(true);
            try {
              if (authMode === 'signin') {
                await signInWithEmail(authEmail, authPassword);
              } else {
                await signUpWithEmail(authEmail, authPassword, authDisplayName);
              }
            } catch {
              // error is surfaced via AuthContext authError
            } finally {
              setAuthBusy(false);
            }
          }}
        >
          {authMode === 'signup' && (
            <div>
              <label htmlFor="auth-display-name" className="block text-[11px] font-medium text-ink-2">
                Display Name (optional)
              </label>
              <input
                id="auth-display-name"
                type="text"
                value={authDisplayName}
                onChange={(e) => setAuthDisplayName(e.target.value)}
                placeholder="Your IGN or handle"
                className="mt-1 w-full rounded-md border border-line bg-inset px-3 py-2 text-xs text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none"
              />
            </div>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-[11px] font-medium text-ink-2">
              Email
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-1 w-full rounded-md border border-line bg-inset px-3 py-2 text-xs text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="auth-password" className="block text-[11px] font-medium text-ink-2">
                Password
              </label>
              {authMode === 'signin' && (
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={async () => {
                    if (!authEmail.trim()) {
                      setAuthNotice('Enter your email above first to reset your password.');
                      return;
                    }
                    setAuthBusy(true);
                    try {
                      await resetPassword(authEmail);
                      setAuthNotice('Password reset email sent. Check your inbox.');
                    } catch {
                      // error surfaced via AuthContext
                    } finally {
                      setAuthBusy(false);
                    }
                  }}
                  className="text-[11px] font-medium text-accent-text hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              )}
            </div>
            <div className="relative mt-1">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="Min. 6 characters"
                className="w-full rounded-md border border-line bg-inset px-3 py-2 pr-14 text-xs text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-medium text-ink-2 hover:text-ink cursor-pointer"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
          </div>

          {authNotice && (
            <p className="rounded-md bg-inset px-3 py-2 text-[11px] text-accent-text">
              {authNotice}
            </p>
          )}

          <button
            type="submit"
            disabled={authBusy}
            className="w-full rounded-md bg-inset px-5 py-2.5 text-xs font-semibold text-ink hover:bg-inset/80 disabled:opacity-50 cursor-pointer"
          >
            {authBusy
              ? 'Please wait…'
              : authMode === 'signin'
                ? 'Sign In with Email'
                : 'Create Account'}
          </button>
        </form>
 </div>
 </div>
 );
 }

 return (
 <div className="space-y-8 pb-16">
 {/* Account Header */}
 <section className="flex flex-col justify-between gap-4 rounded-xl bg-surface pebble-card p-6 sm:flex-row sm:items-center">
 <div>
 <p className="text-xs font-semibold text-accent-text">{t('account_title')}</p>
 <h1 className="mt-1 font-display text-3xl font-bold text-ink">
 {account?.displayName ?? firebaseUser.displayName ?? 'Player Account'}
 </h1>
 <p className="mt-1 font-mono text-xs text-ink-2">
 {account?.email ?? firebaseUser.email}
 {account?.points !== undefined ? ` · ${formatNumber(account.points)} prediction pts` : ''}
 </p>
 </div>

 <div className="flex flex-wrap items-center gap-2.5">
 {account?.isAdmin && onOpenAdmin && (
 <button
 type="button"
 onClick={onOpenAdmin}
 className="rounded-md border border-transparent bg-inset px-3.5 py-2 text-xs font-semibold text-accent-text hover:opacity-90/25 cursor-pointer"
 >
 Ops Admin Console
 </button>
 )}
 <button
 type="button"
 onClick={signOut}
 className="inline-flex items-center gap-1.5 rounded-md border border-transparent bg-inset px-3.5 py-2 text-xs font-semibold text-ink hover:border-red-500/40 hover:text-accent-text cursor-pointer"
 >
 <LogOut className="h-3.5 w-3.5" />
 Sign Out
 </button>
 </div>
 </section>

 {/* 3-Tab Navigation */}
 <div className="flex flex-wrap gap-2 rounded-xl bg-surface pebble-card p-1.5">
 <button
 type="button"
 onClick={() => setActiveTab('profiles')}
 className={`flex-1 min-w-[140px] rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
 activeTab === 'profiles'
 ? 'bg-accent-btn text-accent-btn-fg'
 : 'text-ink hover:bg-inset hover:text-ink'
 }`}
 >
 Profiles &amp; IGN
 </button>
 <button
 type="button"
 onClick={() => setActiveTab('alerts')}
 className={`flex-1 min-w-[140px] rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
 activeTab === 'alerts'
 ? 'bg-accent-btn text-accent-btn-fg'
 : 'text-ink hover:bg-inset hover:text-ink'
 }`}
 >
 Following
 </button>
 <button
 type="button"
 onClick={() => setActiveTab('socials')}
 className={`flex-1 min-w-[140px] rounded-lg px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
 activeTab === 'socials'
 ? 'bg-accent-btn text-accent-btn-fg'
 : 'text-ink hover:bg-inset hover:text-ink'
 }`}
 >
 Socials &amp; Disputes
 </button>
 </div>

 {/* Tab 1: Profiles & IGN */}
 {activeTab === 'profiles' && (
 <>
 {firebaseUser && !authLoading && nextPath?.startsWith('/studio') && !hasVerifiedPlayer && (
 <div className="rounded-xl border border-accent/30 bg-accent/10 p-4 text-[13px] font-medium text-ink">
 Step 2 of 2: Verify your Critical Ops IGN below to unlock CopsHub Studio.
 </div>
 )}
 {/* Claimed & Verified Critical Ops Profiles */}
 <section className="rounded-xl bg-surface pebble-card p-6">
 <div className="flex flex-wrap items-center justify-between gap-2 border-b border-transparent pb-3">
 <div>
 <h2 className="font-display text-2xl font-bold text-ink">
 Your Verified Critical Ops Profiles & Archive Controls
 </h2>
 <p className="text-xs text-ink-2">
 Every verified IGN automatically archives matches & daily snapshots in PostgreSQL. Sync manually, toggle board visibility, or erase your archive anytime.
 </p>
 </div>
 </div>

 {myPlayers.length === 0 ? (
 <p className="mt-4 text-xs text-ink-2">
 You haven&apos;t verified a Critical Ops IGN yet. Use the IGN Ownership Verification form below to claim your profile and start automatic match archiving.
 </p>
 ) : (
 <div className="mt-4 divide-y divide-[var(--border-highlight)]">
 {myPlayers.map((p) => (
 <div
 key={p.copsUserId}
 className="flex flex-col justify-between gap-3 py-3.5 sm:flex-row sm:items-center"
 >
 <div className="flex items-center gap-3">
 <RankEmblem rank={p.currentRank} globalPosition={p.globalPosition} size={36} />
 <div>
 <div className="flex flex-wrap items-center gap-2">
 <button
 type="button"
 onClick={() => onSelectPlayerId(p.copsUserId)}
 className="text-sm font-semibold text-ink transition-colors hover:text-accent-text cursor-pointer"
 >
 {p.clanTag ? `[${p.clanTag}] ` : ''}
 {p.username}
 </button>
 {p.isVerified ? (
 <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink">
 <CheckCircle2 className="h-3.5 w-3.5 text-chart-sage" />
 Verified Owner · Auto-Archiving
 </span>
 ) : (
 <button
 type="button"
 onClick={() => setClaimQuery(p.username)}
 className="text-[11px] font-semibold text-accent-text hover:underline cursor-pointer"
 >
 Complete Ownership Verification
 </button>
 )}
 </div>
 <p className="font-mono text-xs text-ink-2 tabular-nums">
 {getRankLabel(p.currentRank)} · {formatNumber(p.currentMmr)} MMR · {p.regionTag} ·{' '}
 Priority: {p.syncPriority}
 </p>
 </div>
 </div>

 <div className="flex flex-wrap items-center gap-2">
 <button
 type="button"
 disabled={busyPlayerId === p.copsUserId}
 onClick={() => handleSyncPlayer(p.copsUserId)}
 className="inline-flex items-center gap-1.5 rounded-md border border-transparent bg-inset px-3 py-1.5 text-xs font-medium text-ink hover:opacity-90 hover:text-accent-text disabled:opacity-50 cursor-pointer"
 >
 <RefreshCw
 className={`h-3.5 w-3.5 ${busyPlayerId === p.copsUserId ? 'animate-spin' : ''}`}
 />
 Sync Now
 </button>

 <button
 type="button"
 disabled={busyPlayerId === p.copsUserId}
 onClick={() => handleToggleVisibility(p.copsUserId, p.isHidden)}
 className="inline-flex items-center gap-1.5 rounded-md border border-transparent bg-inset px-3 py-1.5 text-xs font-medium text-ink hover:border-ink/20 hover:text-ink disabled:opacity-50 cursor-pointer"
 >
 {p.isHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
 {p.isHidden ? 'Show on Board' : 'Hide from Board'}
 </button>

 <button
 type="button"
 disabled={exportingKey === `${p.copsUserId}:csv`}
 onClick={() => handleExportPlayer(p.copsUserId, 'csv')}
 className="inline-flex items-center gap-1.5 rounded-md border border-transparent bg-inset px-2.5 py-1.5 text-xs font-medium text-ink hover:opacity-90 hover:text-accent-text disabled:opacity-50 cursor-pointer"
 >
 <Download className="h-3.5 w-3.5" />
 {t('profile_export_csv')}
 </button>

 <button
 type="button"
 disabled={exportingKey === `${p.copsUserId}:json`}
 onClick={() => handleExportPlayer(p.copsUserId, 'json')}
 className="inline-flex items-center gap-1.5 rounded-md border border-transparent bg-inset px-2.5 py-1.5 text-xs font-medium text-ink hover:opacity-90 hover:text-accent-text disabled:opacity-50 cursor-pointer"
 >
 <Download className="h-3.5 w-3.5" />
 {t('profile_export_json')}
 </button>

 {confirmDeleteId === p.copsUserId ? (
 <div className="flex items-center gap-1.5">
 <button
 type="button"
 disabled={busyPlayerId === p.copsUserId}
 onClick={() => handleDeleteArchive(p.copsUserId)}
 className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500 cursor-pointer"
 >
 Confirm Delete
 </button>
 <button
 type="button"
 onClick={() => setConfirmDeleteId(null)}
 className="rounded-md border border-transparent px-2.5 py-1.5 text-xs text-ink-2 hover:text-ink cursor-pointer"
 >
 Cancel
 </button>
 </div>
 ) : (
 <button
 type="button"
 onClick={() => setConfirmDeleteId(p.copsUserId)}
 className="inline-flex items-center gap-1.5 rounded-md border border-red-500/25 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-accent-text hover:border-red-500/50 cursor-pointer"
 >
 <Trash2 className="h-3.5 w-3.5" />
 Delete My Data
 </button>
 )}
 </div>
 </div>
 ))}
 </div>
 )}
 </section>

 {/* Claim & Verify IGN */}
 <section className="rounded-xl bg-surface pebble-card p-6 space-y-5">
 <div>
 <h2 className="font-display text-2xl font-bold text-ink">
 Claim & Verify Critical Ops IGN
 </h2>
 <p className="mt-1 text-xs leading-relaxed text-ink-2">
 Prove you control your Critical Ops account using a live in-game check. Once verified,
 your profile is automatically registered for match archiving, C-Ops Rating, Goals, Squads,
 Streamer Mode, and Viewer Queues.
 </p>
 </div>

 <form onSubmit={handleStartClaim} className="space-y-3">
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
 <div>
 <label className="block text-[11px] text-ink-2">Critical Ops IGN or User ID</label>
 <input
 type="text"
 maxLength={40}
 value={claimQuery}
 onChange={(e) => setClaimQuery(e.target.value)}
 placeholder="e.g. Kat2uraYTLive"
 className="mt-1 h-9 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-ink focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 </div>
 <div>
 <label className="block text-[11px] text-ink-2">Region</label>
 <select
 value={claimRegion}
 onChange={(e) => setClaimRegion(e.target.value)}
 className="mt-1 h-9 w-full rounded-md border border-transparent bg-inset px-2.5 text-xs text-ink focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 >
 {REGIONS.map((r) => (
 <option key={r.code} value={r.code}>
 {r.label}
 </option>
 ))}
 </select>
 </div>
 <div>
 <label className="block text-[11px] text-ink-2">Proof Method</label>
 <select
 value={claimMethod}
 onChange={(e) => setClaimMethod(e.target.value as 'invite_toggle' | 'play_1_match')}
 className="mt-1 h-9 w-full rounded-md border border-transparent bg-inset px-2.5 text-xs text-ink focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 >
 <option value="invite_toggle">Fast: Toggle Invite Privacy (~10s)</option>
 <option value="play_1_match">Match Proof: Play 1 Match</option>
 </select>
 </div>
 </div>

 <button
 type="submit"
 disabled={claimBusy || !claimQuery.trim()}
 className="inline-flex items-center gap-2 rounded-md bg-accent-btn text-accent-btn-fg px-4 py-2 text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
 >
 <ShieldCheck className="h-3.5 w-3.5" />
 {claimBusy ? 'Starting Challenge...' : 'Start Verification Challenge'}
 </button>
 </form>

 {claimFeedback && (
 <div className="rounded-lg border border-transparent bg-inset p-3 text-xs text-accent-text">
 {claimFeedback}
 </div>
 )}

 <div className="space-y-2.5 border-t border-transparent pt-4">
 <p className="text-xs font-semibold text-ink">Your Verification Challenges</p>
 {myClaims.length === 0 ? (
 <p className="text-xs text-ink-2">No verification challenges started yet.</p>
 ) : (
 myClaims.slice(0, 6).map((claim) => (
 <div
 key={claim.id}
 className="rounded-lg bg-inset p-3.5 space-y-2"
 >
 <div className="flex flex-wrap items-center justify-between gap-2">
 <div>
 <span className="text-sm font-semibold text-ink">{claim.username}</span>{' '}
 <span className="font-mono text-xs text-accent-text">{claim.challengeCode}</span>
 </div>
 <span
 className={`font-mono text-[11px] uppercase ${
 claim.status === 'verified'
 ? 'text-ink'
 : claim.status === 'pending'
 ? 'text-accent-text'
 : 'text-ink-2'
 }`}
 >
 {claim.status}
 </span>
 </div>

 {claim.status === 'pending' && (
 <>
 <p className="text-xs text-ink-2">
 {claim.proofMethod === 'invite_toggle'
 ? 'Step: Open Critical Ops Settings and toggle "Block Friend Requests" or "Block Clan Requests" once, wait ~10 seconds, then click Verify Ownership Now.'
 : 'Step: Complete 1 Quick, Casual, or Ranked match on this Critical Ops account, then click Verify Ownership Now.'}
 </p>
 <button
 type="button"
 disabled={verifyingClaimId === claim.id}
 onClick={() => handleVerifyClaim(claim.id)}
 className="inline-flex items-center gap-1.5 rounded-md bg-accent-btn px-3 py-1.5 text-xs font-semibold text-accent-btn-fg hover:opacity-90 disabled:opacity-50 cursor-pointer"
 >
 <CheckCircle2 className="h-3.5 w-3.5" />
 {verifyingClaimId === claim.id
 ? 'Checking Live API & Archiving...'
 : 'Verify Ownership Now'}
 </button>
 </>
 )}
 </div>
 ))
 )}
 </div>
 </section>
 </>
 )}

 {/* Tab 3: Socials & Disputes */}
 {activeTab === 'socials' && (
 <section className="space-y-6">
 <div className="space-y-6">
 <div className="rounded-xl bg-surface pebble-card p-5 space-y-3">
 <div className="flex items-center gap-2">
 <Link2 className="h-4 w-4 text-sky-400" />
 <h3 className="font-display text-xl font-bold text-ink">Linked Social Accounts</h3>
 </div>
 <p className="text-xs text-ink-2">
 Attach your YouTube and Discord handles so stream chat commands (!join / !leave) and
 squad rosters recognize your verified account.
 </p>
 <form onSubmit={handleSaveSocials} className="space-y-3">
 <div>
 <label className="block text-[11px] text-ink-2">YouTube Handle</label>
 <input
 type="text"
 maxLength={60}
 value={ytHandle}
 onChange={(e) => setYtHandle(e.target.value)}
 placeholder="@YourChannel"
 className="mt-1 h-9 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-ink focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 </div>
 <div>
 <label className="block text-[11px] text-ink-2">Discord Username</label>
 <input
 type="text"
 maxLength={60}
 value={dcHandle}
 onChange={(e) => setDcHandle(e.target.value)}
 placeholder="username"
 className="mt-1 h-9 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-ink focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 </div>
 <button
 type="submit"
 disabled={socialsSaving}
 className="rounded-md bg-accent-btn text-accent-btn-fg px-4 py-2 text-xs font-semibold hover:opacity-90 disabled:opacity-50 cursor-pointer"
 >
 {socialsSaving ? 'Saving...' : 'Save Linked Handles'}
 </button>
 </form>
 </div>

 <div className="rounded-xl bg-surface pebble-card p-5 space-y-3">
 <div className="flex items-center gap-2">
 <ShieldAlert className="h-4 w-4 text-accent-text" />
 <h3 className="font-display text-xl font-bold text-ink">Ownership Dispute Queue</h3>
 </div>
 <p className="text-xs text-ink-2">
 If someone else already claimed your Critical Ops IGN, submit proof for admin review
 and ownership transfer.
 </p>
 <form onSubmit={handleSubmitDispute} className="space-y-3">
 <input
 type="text"
 maxLength={40}
 value={disputeQuery}
 onChange={(e) => setDisputeQuery(e.target.value)}
 placeholder="Disputed Critical Ops IGN or User ID"
 className="h-9 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-ink focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 <input
 type="text"
 maxLength={120}
 value={disputeReason}
 onChange={(e) => setDisputeReason(e.target.value)}
 placeholder="Reason for dispute"
 className="h-9 w-full rounded-md border border-transparent bg-inset px-3 text-xs text-ink focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 <textarea
 rows={3}
 maxLength={400}
 value={disputeProof}
 onChange={(e) => setDisputeProof(e.target.value)}
 placeholder="Proof note (e.g. YouTube channel link / Discord tag / recent match ID)..."
 className="w-full rounded-md border border-transparent bg-inset p-2.5 text-xs text-ink focus:ring-1 focus:ring-inset focus:ring-accent/40 focus:outline-none"
 />
 <button
 type="submit"
 disabled={disputeSubmitting || !disputeQuery.trim() || !disputeProof.trim()}
 className="w-full rounded-md border border-transparent bg-inset px-4 py-2 text-xs font-semibold text-accent-text hover:opacity-90/25 disabled:opacity-50 cursor-pointer"
 >
 {disputeSubmitting ? 'Submitting...' : 'Submit Ownership Dispute'}
 </button>
 </form>

 {myDisputes.length > 0 && (
 <div className="border-t border-transparent pt-3 space-y-1.5 text-xs">
 <p className="text-[11px] font-semibold text-ink-2">Your Filed Disputes</p>
 {myDisputes.slice(0, 4).map((d) => (
 <div key={d.id} className="flex items-center justify-between text-ink">
 <span>{d.username}</span>
 <span
 className={`font-mono text-[11px] uppercase ${
 d.status === 'approved'
 ? 'text-emerald-400'
 : d.status === 'rejected'
 ? 'text-red-400'
 : 'text-accent-text'
 }`}
 >
 {d.status}
 </span>
 </div>
 ))}
 </div>
 )}
 </div>
 </div>
 </section>
 )}

 {/* Tab 2: Following */}
 {activeTab === 'alerts' && (
 <section className="space-y-6">
 <div className="rounded-xl bg-surface pebble-card p-6 space-y-3">
 <h3 className="font-display text-2xl font-bold text-ink">
 Followed Players ({follows.length})
 </h3>
 <p className="text-xs text-ink-2">
 Click Follow Alerts on any player profile or /live streamer card to track their rank-ups, peak MMR, streaks, and live sessions.
 </p>

 {follows.length === 0 ? (
 <p className="rounded-lg bg-inset p-4 text-xs text-ink-2">
 You aren&apos;t following any players yet.
 </p>
 ) : (
 <div className="divide-y divide-[var(--border-highlight)]">
 {follows.map((f) => (
 <div key={f.id} className="flex items-center justify-between gap-2 py-2.5">
 <div className="min-w-0">
 <button
 type="button"
 onClick={() => onSelectPlayerId(f.targetCopsUserId)}
 className="truncate text-xs font-semibold text-ink hover:text-accent-text cursor-pointer"
 >
 {f.clanTag ? `[${f.clanTag}] ` : ''}
 {f.username}
 </button>
 <p className="font-mono text-[11px] text-ink-2 tabular-nums">
 {getRankLabel(f.currentRank)} · {formatNumber(f.currentMmr)} MMR
 </p>
 </div>
 <button
 type="button"
 onClick={() => handleUnfollow(f.targetCopsUserId, f.username)}
 className="inline-flex items-center gap-1 rounded border border-transparent px-2.5 py-1 text-[11px] text-ink hover:border-red-500/40 hover:text-accent-text cursor-pointer shrink-0"
 >
 <UserMinus className="h-3 w-3" />
 Unfollow
 </button>
 </div>
 ))}
 </div>
 )}
 </div>
 </section>
 )}
 </div>
 );
}
