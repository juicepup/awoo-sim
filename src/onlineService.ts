import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
  updateProfile,
  sendPasswordResetEmail,
  type User
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  writeBatch,
  runTransaction
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export type SeasonName = 'Spring' | 'Summer' | 'Autumn' | 'Winter';
export type RarityTier = 'Common' | 'Uncommon' | 'Rare' | 'Mythic';
export type AvatarId =
  | 'wolf_silver'
  | 'wolf_ember'
  | 'wolf_frost'
  | 'wolf_moss'
  | 'wolf_eclipse'
  | 'wolf_royal'
  | 'wolf_mystic'
  | 'wolf_warden';

export interface AvatarPreset {
  id: AvatarId;
  label: string;
  primary: string;
  secondary: string;
  eye: string;
  accent: string;
  aura: string;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { id: 'wolf_silver', label: 'Silver Pelt', primary: '#6c7785', secondary: '#b9c4cf', eye: '#f2c14e', accent: '#9bb0c1', aura: '#7aa6d8' },
  { id: 'wolf_ember', label: 'Ember Fang', primary: '#8c3b2b', secondary: '#d88c51', eye: '#ffd166', accent: '#f07147', aura: '#e29b3b' },
  { id: 'wolf_frost', label: 'Frostmane', primary: '#5b7a91', secondary: '#d9ecf5', eye: '#70e4ef', accent: '#8ad8f0', aura: '#57c4c9' },
  { id: 'wolf_moss', label: 'Mosswarden', primary: '#496654', secondary: '#96b38f', eye: '#b8f288', accent: '#62b386', aura: '#48a978' },
  { id: 'wolf_eclipse', label: 'Eclipse Shadow', primary: '#2b2e3a', secondary: '#676d80', eye: '#ff6b6b', accent: '#9b72cf', aura: '#a855f7' },
  { id: 'wolf_royal', label: 'Solar Sovereign', primary: '#7c5d36', secondary: '#e4be70', eye: '#fff0a5', accent: '#f2c14e', aura: '#f5b041' },
  { id: 'wolf_mystic', label: 'Hollow Mystic', primary: '#3d3963', secondary: '#897ec2', eye: '#70f5d8', accent: '#c084fc', aura: '#d47aff' },
  { id: 'wolf_warden', label: 'Crimson Sentinel', primary: '#5e2c34', secondary: '#b46f76', eye: '#ffd089', accent: '#d9534f', aura: '#ef6a66' }
];

export const RESERVED_HANDLES = new Set([
  'admin',
  'administrator',
  'system',
  'moderator',
  'mod',
  'staff',
  'support',
  'official',
  'arena',
  'owner',
  'root',
  'null',
  'undefined',
  'awoo',
  'wizard',
  'trader'
]);

export interface UserProfile {
  uid: string;
  username: string;
  avatarId: AvatarId;
  packName: string;
  hoardTitle?: string;
  wins: number;
  bestSeason?: SeasonName;
  bestKnowledge?: number;
  mutationCount?: number;
  gatherTurnsLeft?: number;
  lastGatherDate?: string;
}

export interface StudListing {
  id: string;
  ownerUid: string;
  ownerUsername: string;
  packName: string;
  wolfName: string;
  generation?: number;
  coatPrimary: string;
  coatSecondary: string;
  marking: string;
  eyeColor: string;
  rarityTier: RarityTier;
  mutations: string[];
  familiar?: string;
  listingType: 'stud' | 'pup_exchange';
  feeNote: string;
  status: 'open' | 'claimed';
  claimedByUid?: string;
  claimedByUsername?: string;
  createdAt?: unknown;
}

export interface LadderEntry {
  uid: string;
  username: string;
  avatarId?: AvatarId;
  packName: string;
  season: SeasonName;
  daysSurvived: number;
  blizzardsSurvived: number;
  knowledge: number;
  mutationCount: number;
  pvpWins: number;
  score: number;
}

export interface ChatMessage {
  id: string;
  kind: 'chat' | 'trade' | 'pvp_invite' | 'system';
  uid: string;
  username: string;
  packName: string;
  avatarId?: AvatarId;
  text: string;
  timestamp: number;
  trade?: {
    id: string;
    giveRes: string;
    giveAmt: number;
    wantRes: string;
    wantAmt: number;
    status: 'open' | 'accepted' | 'cancelled';
    acceptedByUsername?: string;
  };
  roomInvite?: {
    roomId: string;
    mode: 'forest_race' | 'totem_siege';
    title: string;
  };
}

export interface OnlinePresence {
  clientId: string;
  uid: string;
  username: string;
  packName: string;
  avatarId?: AvatarId;
  inPvp: boolean;
}

export interface PvpRoomSummary {
  id: string;
  mode: 'forest_race' | 'totem_siege';
  status: 'waiting' | 'active' | 'ended';
  hostUsername: string;
  hostPackName: string;
  guestUsername: string | null;
  guestPackName: string | null;
  timeRemaining: number;
}

export interface PvpWolfEntity {
  id: number;
  name: string;
  coatPrimary: string;
  coatSecondary: string;
  eyeColor: string;
  mutations: string[];
  hasSpear: boolean;
  hasArmor: boolean;
  hasCloak: boolean;
  bravery: number;
  intellect: number;
  side: 'host' | 'guest';
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  carryingMeat: number;
  carryingHeart: boolean;
  carryingJerky: number;
  action: 'idle' | 'move' | 'hunt' | 'haul' | 'steal' | 'capture' | 'attack_tower' | 'defend';
  targetX: number;
  targetY: number;
  targetId: string | null;
  cooldown: number;
  respawnTimer: number;
}

export interface PvpPrey {
  id: string;
  kind: 'rabbit' | 'deer' | 'boar' | 'dire_bear';
  name: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  meat: number;
  alive: boolean;
  respawnTimer: number;
}

export interface PvpCarcass {
  id: string;
  name: string;
  x: number;
  y: number;
  meatLeft: number;
  ownerSide: 'host' | 'guest' | 'neutral';
}

export interface PvpRoomState {
  id: string;
  mode: 'forest_race' | 'totem_siege';
  status: 'waiting' | 'active' | 'ended';
  hostUid: string;
  hostUsername: string;
  hostPackName: string;
  guestUid: string | null;
  guestUsername: string | null;
  guestPackName: string | null;
  timeRemaining: number;
  hostScore: number;
  guestScore: number;
  hostTowerHp: number;
  guestTowerHp: number;
  heartSpawned: boolean;
  heartHolderWolfId: string | null;
  heartPos: { x: number; y: number };
  wolves: PvpWolfEntity[];
  prey: PvpPrey[];
  carcasses: PvpCarcass[];
  feed: string[];
  winnerSide: 'host' | 'guest' | 'draw' | null;
  winReason: string;
}

export type ParticipationMode = 'peaceful' | 'competitive' | 'hardcore';

export interface TerritoryClaim {
  id: string;
  gx: number;
  gy: number;
  zone: string;
  ownerUid: string;
  ownerUsername: string;
  avatarId?: AvatarId;
  packName: string;
  packId?: string;
  royalTitle: string;
  powerScore: number;
  defenseRating: number;
  fortify: number;
  shieldUntilMs: number;
  effectiveShieldUntilMs: number;
  movedAtMs: number;
  wins: number;
  raidsFended: number;
  territorySlots?: number;
  alliedUids?: string[];
  bannerMotif?: string;
  territoryColor?: string;
  participationMode?: ParticipationMode;
  settlementTier?: number;
  specialty?: string;
  description?: string;
  population?: number;
  generations?: number;
  dominion?: number;
  foundedLabel?: string;
  lastUpdatedMs?: number;
  featuredWolvesJson?: string;
  defensiveSquadJson?: string;
}

export interface PackSlotMeta {
  packId: string;
  uid: string;
  packName: string;
  population: number;
  visibility: 'public' | 'dormant' | 'private';
  settlementTier: number;
  foundedLabel?: string;
  savePayload?: string;
  updatedAt?: unknown;
}

export type TerritoryEventKind =
  | 'visit'
  | 'raid'
  | 'alliance_request'
  | 'alliance_accept'
  | 'alliance_gift'
  | 'skirmish'
  | 'pawprint'
  | 'trade_offer'
  | 'courtship_request'
  | 'treaty_offer'
  | 'friendly_battle';

export type TerritoryEventOutcome =
  | 'friendly'
  | 'victory'
  | 'repelled'
  | 'proposed'
  | 'allied'
  | 'gift_sent'
  | 'skirmish_win'
  | 'skirmish_repelled'
  | 'pawprint_left'
  | 'trade_open'
  | 'courtship_sent'
  | 'treaty_signed'
  | 'friendly_win'
  | 'friendly_loss';

export interface TerritoryEvent {
  id: string;
  kind: TerritoryEventKind;
  sectorId: string;
  actorUid: string;
  actorUsername: string;
  actorPackName: string;
  actorPower: number;
  targetUid: string;
  targetPackName: string;
  outcome: TerritoryEventOutcome;
  spoilsNote: string;
  deltaIntegrity: number;
  giftRes?: string;
  giftAmount?: number;
  message?: string;
  txNonce?: string;
  createdAtMs: number;
}

export interface TerritoryFairnessCheck {
  canVisit: boolean;
  visitReason: string;
  canAttack: boolean;
  attackReason: string;
  canSkirmish: boolean;
  skirmishReason: string;
  fairBandLabel: string;
  shieldRemainingSec: number;
  winChancePct: number;
  skirmishWinChancePct: number;
  isAllied: boolean;
}

const SETTLER_SHIELD_MS = 10 * 60 * 1000;
const POST_RAID_SHIELD_MS = 10 * 60 * 1000;
const RELOCATE_COOLDOWN_MS = 90 * 1000;
const RAID_COOLDOWN_MS = 75 * 1000;
const SKIRMISH_COOLDOWN_MS = 45 * 1000;
const VISIT_COOLDOWN_MS = 45 * 1000;
const GIFT_COOLDOWN_MS = 35 * 1000;
const FAIR_MIN_RATIO = 0.45;
const FAIR_MAX_RATIO = 1.75;
const MAX_ALLIED_PACKS = 8;
const ALLOWED_GIFT_RESOURCES = new Set([
  'berries',
  'meat',
  'jerky',
  'herbs',
  'sticks',
  'stones',
  'bones',
  'sharpFlint',
  'rareHerbs'
]);

function normalizeTerritoryKind(val: unknown): TerritoryEventKind {
  if (
    val === 'raid' ||
    val === 'alliance_request' ||
    val === 'alliance_accept' ||
    val === 'alliance_gift' ||
    val === 'skirmish' ||
    val === 'pawprint' ||
    val === 'trade_offer' ||
    val === 'courtship_request' ||
    val === 'treaty_offer' ||
    val === 'friendly_battle'
  ) {
    return val;
  }
  return 'visit';
}

function normalizeTerritoryOutcome(val: unknown): TerritoryEventOutcome {
  if (
    val === 'victory' ||
    val === 'repelled' ||
    val === 'proposed' ||
    val === 'allied' ||
    val === 'gift_sent' ||
    val === 'skirmish_win' ||
    val === 'skirmish_repelled' ||
    val === 'pawprint_left' ||
    val === 'trade_open' ||
    val === 'courtship_sent' ||
    val === 'treaty_signed' ||
    val === 'friendly_win' ||
    val === 'friendly_loss'
  ) {
    return val;
  }
  return 'friendly';
}

function normalizeParticipationMode(val: unknown): ParticipationMode {
  if (val === 'competitive' || val === 'hardcore') return val;
  return 'peaceful';
}

function normalizePackId(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const clean = val.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return clean.length >= 6 ? clean : undefined;
}

function normalizeHexColor(val: unknown, fallback = '#e8b84b'): string {
  if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) return val.trim();
  return fallback;
}

function sanitizeUidList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(clean) || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= MAX_ALLIED_PACKS) break;
  }
  return out;
}

function sanitizeString(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen) || fallback;
}

export function normalizeAvatarId(val: unknown): AvatarId {
  const s = typeof val === 'string' ? val.trim() : '';
  return AVATAR_PRESETS.some((a) => a.id === s) ? (s as AvatarId) : 'wolf_silver';
}

export function isReservedUsername(raw: string): boolean {
  const lower = raw.trim().toLowerCase();
  return RESERVED_HANDLES.has(lower) || /^(guest_|admin_|system_|mod_|staff_)/.test(lower);
}

export function validateUsernameFormat(raw: string): { valid: boolean; clean: string; error?: string } {
  const clean = sanitizeString(raw, 20);
  if (clean.length < 2 || clean.length > 20) {
    return { valid: false, clean, error: 'Username must be 2–20 characters.' };
  }
  if (!/^[a-zA-Z0-9_]+$/.test(clean)) {
    return { valid: false, clean, error: 'Use only letters, numbers, and underscores (_).' };
  }
  if (isReservedUsername(clean)) {
    return { valid: false, clean, error: 'That username prefix or handle is reserved.' };
  }
  return { valid: true, clean };
}

function buildFallbackUsername(raw: string, fallbackUid: string): string {
  const cleanUid = fallbackUid.replace(/[^a-zA-Z0-9]/g, '') || '00001';
  const alnum = sanitizeString(raw, 24).replace(/[^a-zA-Z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  let candidate = alnum.slice(0, 14);
  if (candidate.length < 2 || isReservedUsername(candidate) || !/^[a-zA-Z0-9_]+$/.test(candidate)) {
    candidate = `Wolf_${cleanUid.slice(0, 6)}`;
  }
  return candidate.slice(0, 20);
}

function sanitizeUsername(raw: string, fallbackUid: string): string {
  const cleanUid = fallbackUid.replace(/[^a-zA-Z0-9]/g, '') || '00001';
  const cleaned = sanitizeString(raw, 20).replace(/[^a-zA-Z0-9_]/g, '_');
  if (cleaned.length >= 2 && !isReservedUsername(cleaned)) return cleaned;
  return `Wolf_${cleanUid.slice(0, 6)}`;
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function normalizeSeason(val: unknown): SeasonName {
  if (val === 'Spring' || val === 'Summer' || val === 'Autumn' || val === 'Winter') return val;
  return 'Spring';
}

function mapAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  const message = (err as { message?: string })?.message || String(err);
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is disabled on this project. Use "Continue with Google" below (or enable Email/Password in Firebase Console -> Authentication -> Sign-in method).';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Switch to Sign In instead.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Invalid email or password.';
  }
  if (code === 'auth/weak-password') {
    return 'Password should be at least 6 characters.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return 'Google Sign-In window was closed before completing. Please try again.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Sign-In popup was blocked by your browser. Allow popups for this site or try again.';
  }
  if (code === 'auth/operation-not-supported-in-this-environment') {
    return 'Embedded browser blocked popup sign-in. Switching to redirect sign-in or open in a full tab.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many failed attempts. Wait a moment before trying again.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error while reaching Firebase Auth. Check your connection and retry.';
  }
  if (code === 'auth/user-disabled') {
    return 'This account has been disabled.';
  }
  if (code === 'auth/account-exists-with-different-credential') {
    return 'An account already exists with this email using another sign-in method.';
  }
  if (code === 'auth/unauthorized-domain') {
    return 'This domain is not yet authorized in Firebase Console Auth settings.';
  }
  return message;
}

class AwooOnlineService {
  user: User | null = null;
  profile: UserProfile | null = null;
  authReady = false;
  authError: string | null = null;

  wsConnected = false;
  onlineUsers: OnlinePresence[] = [];
  chatMessages: ChatMessage[] = [];
  unreadChat = 0;
  pvpRooms: PvpRoomSummary[] = [];
  activePvpRoom: PvpRoomState | null = null;
  studListings: StudListing[] = [];
  ladderEntries: LadderEntry[] = [];
  worldTerritories: TerritoryClaim[] = [];
  territoryEvents: TerritoryEvent[] = [];
  myTerritory: TerritoryClaim | null = null;

  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingUsername: string | null = null;
  private registrationInProgress = false;
  private profileSyncPromise: Promise<UserProfile> | null = null;
  private profileSyncUid: string | null = null;
  private localPackName = 'Hollow Creek Pack';
  private guestId: string;
  private lastRecordedRoomEndId: string | null = null;
  private lastRaidAtMs = 0;
  private lastSkirmishAtMs = 0;
  private lastVisitAtMs = 0;
  private lastGiftAtMs = 0;
  private seenTerritoryEventIds = new Set<string>();

  constructor() {
    this.guestId = this.getOrCreateGuestId();
    this.loadSeenTerritoryEvents();
    this.initAuth();
    this.connectWs();
  }

  private loadSeenTerritoryEvents(): void {
    try {
      const raw = localStorage.getItem('awoo_seen_territory_events');
      if (raw) {
        const arr = JSON.parse(raw) as unknown[];
        if (Array.isArray(arr)) {
          arr.slice(-120).forEach((id) => {
            if (typeof id === 'string') this.seenTerritoryEventIds.add(id);
          });
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  private markTerritoryEventSeen(id: string): void {
    if (!id || this.seenTerritoryEventIds.has(id)) return;
    this.seenTerritoryEventIds.add(id);
    try {
      const list = Array.from(this.seenTerritoryEventIds).slice(-120);
      localStorage.setItem('awoo_seen_territory_events', JSON.stringify(list));
    } catch {
      // ignore storage errors
    }
  }

  private getOrCreateGuestId(): string {
    try {
      const existing = localStorage.getItem('awoo_guest_id');
      if (existing && /^[a-zA-Z0-9_-]{4,40}$/.test(existing)) return existing;
      const fresh = `guest_${Math.random().toString(36).slice(2, 8)}`;
      localStorage.setItem('awoo_guest_id', fresh);
      return fresh;
    } catch {
      return `guest_${Math.random().toString(36).slice(2, 8)}`;
    }
  }

  private emitUpdate(): void {
    window.dispatchEvent(new CustomEvent('awoo-online-update'));
  }

  private async syncProfileAndOnlineState(u: User, chosenUsername?: string, strictHandle = false): Promise<UserProfile> {
    const profile = await this.ensureUserProfile(u, chosenUsername, strictHandle);
    this.authError = null;
    await Promise.allSettled([
      this.fetchStudMarket(),
      this.fetchLadder(),
      this.fetchWorldTerritories()
    ]);
    await this.identifyWs();
    this.emitUpdate();
    return profile;
  }

  private initAuth(): void {
    void getRedirectResult(auth).catch((err) => {
      const msg = mapAuthError(err);
      if (msg) {
        this.authError = msg;
        this.emitUpdate();
      }
    });

    onAuthStateChanged(auth, async (u) => {
      this.user = u;
      this.authReady = true;
      if (this.registrationInProgress) {
        return;
      }
      if (u) {
        try {
          await this.syncProfileAndOnlineState(u, this.pendingUsername || undefined, !!this.pendingUsername);
          this.pendingUsername = null;
          return;
        } catch (err) {
          this.pendingUsername = null;
          this.authError = err instanceof Error ? err.message : 'Profile sync failed.';
          console.warn('Profile sync warning:', err);
        }
      } else {
        this.profile = null;
        this.authError = null;
        this.profileSyncPromise = null;
        this.profileSyncUid = null;
        this.worldTerritories = [];
        this.territoryEvents = [];
        this.myTerritory = null;
      }
      await this.identifyWs();
      this.emitUpdate();
    });
  }

  async retryProfileSync(): Promise<{ ok: boolean; error?: string }> {
    const u = this.user || auth.currentUser;
    if (!u) return { ok: false, error: 'Not signed in.' };
    this.user = u;
    this.profileSyncPromise = null;
    this.profileSyncUid = null;
    try {
      await this.syncProfileAndOnlineState(u);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not sync pack profile.';
      this.authError = msg;
      this.emitUpdate();
      return { ok: false, error: msg };
    }
  }

  private ensureUserProfile(u: User, chosenUsername?: string, strictHandle = false): Promise<UserProfile> {
    if (!chosenUsername && !strictHandle && this.profile && this.profile.uid === u.uid) {
      return Promise.resolve(this.profile);
    }
    if (!chosenUsername && !strictHandle && this.profileSyncPromise && this.profileSyncUid === u.uid) {
      return this.profileSyncPromise;
    }
    const run = this._runEnsureUserProfile(u, chosenUsername, strictHandle).finally(() => {
      if (this.profileSyncPromise === run) {
        this.profileSyncPromise = null;
        this.profileSyncUid = null;
      }
    });
    if (!chosenUsername && !strictHandle) {
      this.profileSyncUid = u.uid;
      this.profileSyncPromise = run;
    }
    return run;
  }

  private async _runEnsureUserProfile(u: User, chosenUsername?: string, strictHandle = false): Promise<UserProfile> {
    const userPath = `users/${u.uid}`;
    const userRef = doc(db, 'users', u.uid);
    const privRef = doc(db, 'users', u.uid, 'private', 'info');

    try {
      const snap = await getDoc(userRef);
      const email = sanitizeString(u.email || `${u.uid}@awoo.local`, 120, `${u.uid}@awoo.local`);
      const today = todayKey();

      if (!snap.exists()) {
        const rawSeed = chosenUsername || u.displayName || email.split('@')[0] || `Wolf_${u.uid.slice(0, 5)}`;
        const packName = sanitizeString(this.localPackName, 36, 'Hollow Creek Pack');
        const cleanUid = u.uid.replace(/[^a-zA-Z0-9]/g, '') || '00001';
        let baseHandle = strictHandle
          ? sanitizeString(rawSeed, 20)
          : buildFallbackUsername(rawSeed, u.uid);
        if (!validateUsernameFormat(baseHandle).valid && !strictHandle) {
          baseHandle = `Wolf_${cleanUid.slice(0, 6)}`;
        }

        const createdUsername = await runTransaction(db, async (tx) => {
          const existingProfile = await tx.get(userRef);
          if (existingProfile.exists()) {
            return String(existingProfile.data()?.username || baseHandle);
          }

          let finalHandle = baseHandle;
          let claimRef = doc(db, 'usernames', finalHandle.toLowerCase());
          let claimSnap = await tx.get(claimRef);

          if (claimSnap.exists() && String(claimSnap.data()?.uid || '') !== u.uid) {
            if (strictHandle) {
              throw new Error('USERNAME_TAKEN');
            }
            const suffix = cleanUid.slice(0, 4) || '01';
            finalHandle = `${baseHandle.slice(0, 15)}_${suffix}`;
            claimRef = doc(db, 'usernames', finalHandle.toLowerCase());
            claimSnap = await tx.get(claimRef);
            if (claimSnap.exists() && String(claimSnap.data()?.uid || '') !== u.uid) {
              finalHandle = `Wolf_${cleanUid.slice(0, 10)}`;
              claimRef = doc(db, 'usernames', finalHandle.toLowerCase());
            }
          }

          tx.set(userRef, {
            uid: u.uid,
            username: finalHandle,
            avatarId: 'wolf_silver' as AvatarId,
            packName,
            hoardTitle: 'Wandering Pack',
            wins: 0,
            bestSeason: 'Spring' as SeasonName,
            bestKnowledge: 0,
            mutationCount: 0,
            gatherTurnsLeft: 5,
            lastGatherDate: today,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
          });
          tx.set(claimRef, {
            uid: u.uid,
            username: finalHandle,
            updatedAt: serverTimestamp()
          });
          return finalHandle;
        });

        // Best-effort private PII sync; never block account login if private doc write warns
        try {
          const privSnap = await getDoc(privRef);
          if (!privSnap.exists()) {
            await setDoc(privRef, {
              uid: u.uid,
              email,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp()
            });
          }
        } catch (privErr) {
          console.warn('Private info sync warning:', privErr);
        }

        this.profile = {
          uid: u.uid,
          username: createdUsername,
          avatarId: 'wolf_silver',
          packName,
          hoardTitle: 'Wandering Pack',
          wins: 0,
          bestSeason: 'Spring',
          bestKnowledge: 0,
          mutationCount: 0,
          gatherTurnsLeft: 5,
          lastGatherDate: today
        };
        this.authError = null;
        return this.profile;
      }

      const data = snap.data() as Record<string, unknown>;
      const turnsReset = data.lastGatherDate !== today;
      const profile: UserProfile = {
        uid: u.uid,
        username: sanitizeUsername(String(data.username || ''), u.uid),
        avatarId: normalizeAvatarId(data.avatarId),
        packName: sanitizeString(data.packName, 36, this.localPackName),
        hoardTitle: sanitizeString(data.hoardTitle, 48, 'Wandering Pack'),
        wins: Number(data.wins || 0),
        bestSeason: normalizeSeason(data.bestSeason),
        bestKnowledge: Number(data.bestKnowledge || 0),
        mutationCount: Number(data.mutationCount || 0),
        gatherTurnsLeft: turnsReset ? 5 : Number(data.gatherTurnsLeft ?? 5),
        lastGatherDate: today
      };

      if (turnsReset) {
        try {
          await updateDoc(userRef, {
            gatherTurnsLeft: 5,
            lastGatherDate: today,
            updatedAt: serverTimestamp()
          });
        } catch (resetErr) {
          console.warn('Daily turn reset skipped:', resetErr);
        }
      }

      this.profile = profile;
      this.authError = null;
      return profile;
    } catch (err) {
      if (err instanceof Error && err.message === 'USERNAME_TAKEN') {
        throw err;
      }
      handleFirestoreError(err, OperationType.GET, userPath);
    }
  }

  setLocalPackContext(packName: string): void {
    const cleaned = sanitizeString(packName, 36, 'Hollow Creek Pack');
    if (cleaned !== this.localPackName) {
      this.localPackName = cleaned;
      void this.identifyWs();
    }
  }

  getActiveUid(): string {
    return this.user?.uid || this.guestId;
  }

  getActiveUsername(): string {
    if (this.profile?.username) return this.profile.username;
    if (this.user?.displayName) return sanitizeUsername(this.user.displayName, this.user.uid);
    return `Guest_${this.guestId.slice(-4)}`;
  }

  getActiveAvatarId(): AvatarId {
    return normalizeAvatarId(this.profile?.avatarId);
  }

  getActivePackName(): string {
    return this.localPackName || this.profile?.packName || 'Hollow Creek Pack';
  }

  async checkUsernameAvailability(rawUsername: string): Promise<{ available: boolean; reason?: string; clean: string }> {
    const check = validateUsernameFormat(rawUsername);
    if (!check.valid) {
      return { available: false, reason: check.error, clean: check.clean };
    }
    const lower = check.clean.toLowerCase();
    if (this.profile && this.profile.username.toLowerCase() === lower) {
      return { available: true, reason: 'Your current Alpha handle.', clean: check.clean };
    }
    if (!this.user) {
      return { available: true, reason: 'Format looks good (verified on sign-in).', clean: check.clean };
    }
    try {
      const snap = await getDoc(doc(db, 'usernames', lower));
      if (!snap.exists()) {
        return { available: true, reason: 'Username is available!', clean: check.clean };
      }
      const ownerUid = String(snap.data()?.uid || '');
      if (ownerUid === this.user.uid) {
        return { available: true, reason: 'Your handle.', clean: check.clean };
      }
      return { available: false, reason: 'Already claimed by another pack.', clean: check.clean };
    } catch {
      return { available: false, reason: 'Could not verify username availability right now.', clean: check.clean };
    }
  }

  async updateAccountProfile(input: { username?: string; avatarId?: AvatarId }): Promise<{ ok: boolean; error?: string }> {
    if (!this.user || !this.profile) {
      return { ok: false, error: 'Sign in first to customize your profile picture and username.' };
    }
    const uid = this.user.uid;
    const nextAvatar = input.avatarId ? normalizeAvatarId(input.avatarId) : this.profile.avatarId;
    const rawUsername = typeof input.username === 'string' ? input.username : this.profile.username;
    const oldUsername = this.profile.username;
    const wantsUsernameChange = rawUsername.trim() !== oldUsername;

    let cleanName = oldUsername;
    if (wantsUsernameChange) {
      const check = validateUsernameFormat(rawUsername);
      if (!check.valid) {
        return { ok: false, error: check.error || 'Invalid username.' };
      }
      cleanName = check.clean;
    }

    const userRef = doc(db, 'users', uid);
    const oldLower = oldUsername.toLowerCase();
    const newLower = cleanName.toLowerCase();
    const newClaimRef = doc(db, 'usernames', newLower);
    const oldClaimRef = doc(db, 'usernames', oldLower);

    try {
      await runTransaction(db, async (tx) => {
        const uSnap = await tx.get(userRef);
        if (!uSnap.exists()) throw new Error('PROFILE_MISSING');

        if (wantsUsernameChange) {
          const newClaimSnap = await tx.get(newClaimRef);
          if (newClaimSnap.exists() && String(newClaimSnap.data()?.uid || '') !== uid) {
            throw new Error('USERNAME_TAKEN');
          }
          if (oldLower !== newLower) {
            const oldClaimSnap = await tx.get(oldClaimRef);
            if (oldClaimSnap.exists() && String(oldClaimSnap.data()?.uid || '') === uid) {
              tx.delete(oldClaimRef);
            }
          }
          tx.set(newClaimRef, {
            uid,
            username: cleanName,
            updatedAt: serverTimestamp()
          });
        }

        const updatePayload: Record<string, unknown> = {
          avatarId: nextAvatar,
          updatedAt: serverTimestamp()
        };
        if (wantsUsernameChange) {
          updatePayload.username = cleanName;
        }
        tx.update(userRef, updatePayload);
      });

      this.profile.username = cleanName;
      this.profile.avatarId = nextAvatar;

      if (wantsUsernameChange) {
        await updateProfile(this.user, { displayName: cleanName }).catch(() => undefined);
      }

      // Propagate new username & avatarId to active territory claim & survival ladder entry
      if (this.myTerritory) {
        await updateDoc(doc(db, 'world_territories', this.myTerritory.id), {
          ownerUsername: cleanName,
          avatarId: nextAvatar,
          updatedAt: serverTimestamp()
        }).catch(() => undefined);
      }
      const ladderRef = doc(db, 'ladder_entries', uid);
      const ladderSnap = await getDoc(ladderRef).catch(() => null);
      if (ladderSnap?.exists()) {
        await updateDoc(ladderRef, {
          username: cleanName,
          avatarId: nextAvatar,
          updatedAt: serverTimestamp()
        }).catch(() => undefined);
      }

      await this.identifyWs();
      this.emitUpdate();
      return { ok: true };
    } catch (err) {
      if (err instanceof Error && err.message === 'USERNAME_TAKEN') {
        return { ok: false, error: `"${cleanName}" is already taken by another pack.` };
      }
      const code = (err as { code?: string })?.code || '';
      if (code === 'permission-denied') {
        return { ok: false, error: 'That username is reserved, taken, or invalid.' };
      }
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  }

  async registerWithEmail(username: string, email: string, password: string, packName?: string): Promise<{ ok: boolean; error?: string }> {
    const check = validateUsernameFormat(username);
    const cleanEmail = sanitizeString(email, 120);
    if (!check.valid) {
      return { ok: false, error: check.error || 'Username must be 2–20 letters, numbers, or underscores.' };
    }
    const cleanName = check.clean;
    if (!cleanEmail.includes('@')) {
      return { ok: false, error: 'Please provide a valid email address.' };
    }
    if (!password || password.length < 6) {
      return { ok: false, error: 'Password must be at least 6 characters.' };
    }
    if (packName) this.localPackName = sanitizeString(packName, 36, this.localPackName);
    this.pendingUsername = cleanName;
    this.registrationInProgress = true;
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      try {
        await updateProfile(cred.user, { displayName: cleanName }).catch(() => undefined);
        await this.syncProfileAndOnlineState(cred.user, cleanName, true);
      } catch (profileErr) {
        await cred.user.delete().catch(() => undefined);
        this.pendingUsername = null;
        this.registrationInProgress = false;
        if (profileErr instanceof Error && profileErr.message === 'USERNAME_TAKEN') {
          return { ok: false, error: `Username "${cleanName}" is already taken. Choose another handle.` };
        }
        const detail = profileErr instanceof Error ? profileErr.message : '';
        return {
          ok: false,
          error: detail && !detail.startsWith('{')
            ? detail
            : 'Could not create Alpha profile. Check your username and try again.'
        };
      }
      this.pendingUsername = null;
      this.registrationInProgress = false;
      this.user = cred.user;
      return { ok: true };
    } catch (err) {
      this.pendingUsername = null;
      this.registrationInProgress = false;
      return { ok: false, error: mapAuthError(err) };
    }
  }

  async loginWithEmail(email: string, password: string): Promise<{ ok: boolean; error?: string }> {
    const cleanEmail = sanitizeString(email, 120);
    if (!cleanEmail || !password) {
      return { ok: false, error: 'Enter both email and password.' };
    }
    if (!cleanEmail.includes('@')) {
      return { ok: false, error: 'Sign in using your account Email Address (not your @username).' };
    }
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      this.user = cred.user;
      try {
        await this.syncProfileAndOnlineState(cred.user);
      } catch (profileErr) {
        return {
          ok: false,
          error: profileErr instanceof Error && !profileErr.message.startsWith('{')
            ? profileErr.message
            : 'Signed into Auth, but pack profile failed to load. Click Retry Sync.'
        };
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: mapAuthError(err) };
    }
  }

  async loginWithGoogle(): Promise<{ ok: boolean; error?: string; redirected?: boolean }> {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const cred = await signInWithPopup(auth, provider);
      this.user = cred.user;
      try {
        await this.syncProfileAndOnlineState(cred.user);
      } catch (profileErr) {
        return {
          ok: false,
          error: profileErr instanceof Error && !profileErr.message.startsWith('{')
            ? profileErr.message
            : 'Signed in with Google, but pack profile failed to load. Click Retry Sync.'
        };
      }
      return { ok: true };
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        try {
          await signInWithRedirect(auth, provider);
          return { ok: true, redirected: true };
        } catch (redirErr) {
          return { ok: false, error: mapAuthError(redirErr) };
        }
      }
      return { ok: false, error: mapAuthError(err) };
    }
  }

  async sendPasswordReset(email: string): Promise<{ ok: boolean; error?: string }> {
    const cleanEmail = sanitizeString(email, 120);
    if (!cleanEmail.includes('@')) return { ok: false, error: 'Enter your email address first.' };
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: mapAuthError(err) };
    }
  }

  async logout(): Promise<void> {
    await signOut(auth);
    this.profile = null;
    this.identifyWs();
    this.emitUpdate();
  }

  async updateProfileFields(fields: Partial<Pick<UserProfile, 'username' | 'packName' | 'hoardTitle' | 'wins' | 'bestSeason' | 'bestKnowledge' | 'mutationCount' | 'gatherTurnsLeft' | 'lastGatherDate'>>): Promise<void> {
    if (!this.user || !this.profile) return;
    const userPath = `users/${this.user.uid}`;
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof fields.username === 'string') {
      const uName = sanitizeUsername(fields.username, this.user.uid);
      payload.username = uName;
      this.profile.username = uName;
    }
    if (typeof fields.packName === 'string') {
      const pName = sanitizeString(fields.packName, 36, this.profile.packName);
      payload.packName = pName;
      this.profile.packName = pName;
    }
    if (typeof fields.hoardTitle === 'string') {
      const hTitle = sanitizeString(fields.hoardTitle, 48, 'Wandering Pack');
      payload.hoardTitle = hTitle;
      this.profile.hoardTitle = hTitle;
    }
    if (typeof fields.wins === 'number' && Number.isFinite(fields.wins)) {
      const wins = Math.max(0, Math.min(100000, Math.round(fields.wins)));
      payload.wins = wins;
      this.profile.wins = wins;
    }
    if (fields.bestSeason) {
      const s = normalizeSeason(fields.bestSeason);
      payload.bestSeason = s;
      this.profile.bestSeason = s;
    }
    if (typeof fields.bestKnowledge === 'number' && Number.isFinite(fields.bestKnowledge)) {
      const k = Math.max(0, Math.min(1000000, Math.round(fields.bestKnowledge)));
      payload.bestKnowledge = k;
      this.profile.bestKnowledge = k;
    }
    if (typeof fields.mutationCount === 'number' && Number.isFinite(fields.mutationCount)) {
      const m = Math.max(0, Math.min(500, Math.round(fields.mutationCount)));
      payload.mutationCount = m;
      this.profile.mutationCount = m;
    }
    if (typeof fields.gatherTurnsLeft === 'number' && Number.isFinite(fields.gatherTurnsLeft)) {
      const g = Math.max(0, Math.min(30, Math.round(fields.gatherTurnsLeft)));
      payload.gatherTurnsLeft = g;
      this.profile.gatherTurnsLeft = g;
    }
    if (typeof fields.lastGatherDate === 'string') {
      const d = sanitizeString(fields.lastGatherDate, 16, todayKey());
      payload.lastGatherDate = d;
      this.profile.lastGatherDate = d;
    }

    try {
      await updateDoc(doc(db, 'users', this.user.uid), payload);
      this.identifyWs();
      this.emitUpdate();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }
  }

  async savePackToCloud(packName: string, jsonPayload: string): Promise<{ ok: boolean; error?: string }> {
    if (!this.user) return { ok: false, error: 'Sign in first to use Cloud Pack Saves.' };
    if (!jsonPayload || jsonPayload.length < 2 || jsonPayload.length > 245000) {
      return { ok: false, error: 'Pack save payload size out of bounds.' };
    }
    const path = `pack_saves/${this.user.uid}`;
    const ref = doc(db, 'pack_saves', this.user.uid);
    const cleanPack = sanitizeString(packName, 36, 'Hollow Creek Pack');
    try {
      const existing = await getDoc(ref);
      if (existing.exists()) {
        await updateDoc(ref, {
          packName: cleanPack,
          savePayload: jsonPayload,
          updatedAt: serverTimestamp()
        });
      } else {
        await setDoc(ref, {
          uid: this.user.uid,
          packName: cleanPack,
          savePayload: jsonPayload,
          updatedAt: serverTimestamp()
        });
      }
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  async loadPackFromCloud(): Promise<{ ok: boolean; savePayload?: string; packName?: string; error?: string }> {
    if (!this.user) return { ok: false, error: 'Sign in first to load from Cloud.' };
    const path = `pack_saves/${this.user.uid}`;
    try {
      const snap = await getDoc(doc(db, 'pack_saves', this.user.uid));
      if (!snap.exists()) return { ok: false, error: 'No cloud save found for this account yet.' };
      const data = snap.data() as Record<string, unknown>;
      return {
        ok: true,
        packName: String(data.packName || ''),
        savePayload: String(data.savePayload || '')
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
    }
  }

  async fetchStudMarket(): Promise<StudListing[]> {
    if (!this.user) {
      this.studListings = [];
      return [];
    }
    const path = 'stud_market';
    try {
      const q = query(collection(db, 'stud_market'), where('status', '==', 'open'), limit(30));
      const snap = await getDocs(q);
      const list: StudListing[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        list.push({
          id: String(d.id || docSnap.id),
          ownerUid: String(d.ownerUid || ''),
          ownerUsername: String(d.ownerUsername || 'WolfPack'),
          packName: String(d.packName || 'Wild Pack'),
          wolfName: String(d.wolfName || 'Wolf'),
          generation: Number(d.generation || 1),
          coatPrimary: String(d.coatPrimary || '#5c6672'),
          coatSecondary: String(d.coatSecondary || '#a5b0ba'),
          marking: String(d.marking || 'none'),
          eyeColor: String(d.eyeColor || '#e6b85c'),
          rarityTier: (d.rarityTier as RarityTier) || 'Common',
          mutations: Array.isArray(d.mutations) ? d.mutations.map(String) : [],
          familiar: d.familiar ? String(d.familiar) : '',
          listingType: d.listingType === 'pup_exchange' ? 'pup_exchange' : 'stud',
          feeNote: String(d.feeNote || 'Bloodline Gift'),
          status: d.status === 'claimed' ? 'claimed' : 'open',
          claimedByUid: d.claimedByUid ? String(d.claimedByUid) : undefined,
          claimedByUsername: d.claimedByUsername ? String(d.claimedByUsername) : undefined,
          createdAt: d.createdAt
        });
      });
      this.studListings = list;
      this.emitUpdate();
      return list;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  }

  async postStudListing(input: {
    wolfName: string;
    generation?: number;
    coatPrimary: string;
    coatSecondary: string;
    marking: string;
    eyeColor: string;
    rarityTier: RarityTier;
    mutations: string[];
    familiar?: string;
    listingType: 'stud' | 'pup_exchange';
    feeNote: string;
  }): Promise<{ ok: boolean; error?: string }> {
    if (!this.user || !this.profile) {
      return { ok: false, error: 'Sign in required to list on the Studding Market.' };
    }
    const id = `stud_${this.user.uid.slice(0, 6)}_${Date.now().toString(36)}`;
    const path = `stud_market/${id}`;
    const validMuts = (input.mutations || [])
      .map((m) => sanitizeString(m, 48))
      .filter((m) => m.length > 0)
      .slice(0, 6);
    const tier: RarityTier = ['Common', 'Uncommon', 'Rare', 'Mythic'].includes(input.rarityTier)
      ? input.rarityTier
      : 'Common';
    const docData = {
      id,
      ownerUid: this.user.uid,
      ownerUsername: this.profile.username,
      packName: sanitizeString(this.localPackName || this.profile.packName, 36, 'Hollow Creek Pack'),
      wolfName: sanitizeString(input.wolfName, 28, 'Pack Wolf'),
      generation: Math.max(1, Math.min(999, Math.round(Number(input.generation || 1)))),
      coatPrimary: sanitizeString(input.coatPrimary, 20, '#5c6672').padEnd(4, '0'),
      coatSecondary: sanitizeString(input.coatSecondary, 20, '#a5b0ba').padEnd(4, '0'),
      marking: sanitizeString(input.marking, 32, 'none'),
      eyeColor: sanitizeString(input.eyeColor, 20, '#e6b85c').padEnd(4, '0'),
      rarityTier: tier,
      mutations: validMuts,
      familiar: sanitizeString(input.familiar || '', 40, ''),
      listingType: input.listingType === 'pup_exchange' ? 'pup_exchange' : 'stud',
      feeNote: sanitizeString(input.feeNote, 64, 'Cross-Pack Alliance'),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };
    try {
      await setDoc(doc(db, 'stud_market', id), docData);
      await this.fetchStudMarket();
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  async claimStudListing(listingId: string): Promise<{ ok: boolean; error?: string }> {
    if (!this.user || !this.profile) {
      return { ok: false, error: 'Sign in required to claim or stud with another pack.' };
    }
    const path = `stud_market/${listingId}`;
    try {
      await updateDoc(doc(db, 'stud_market', listingId), {
        status: 'claimed',
        claimedByUid: this.user.uid,
        claimedByUsername: this.profile.username,
        updatedAt: serverTimestamp()
      });
      await this.fetchStudMarket();
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async deleteStudListing(listingId: string): Promise<{ ok: boolean; error?: string }> {
    if (!this.user) return { ok: false, error: 'Sign in required.' };
    const path = `stud_market/${listingId}`;
    try {
      await deleteDoc(doc(db, 'stud_market', listingId));
      await this.fetchStudMarket();
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  async fetchLadder(): Promise<LadderEntry[]> {
    if (!this.user) {
      this.ladderEntries = [];
      return [];
    }
    const path = 'ladder_entries';
    try {
      const q = query(
        collection(db, 'ladder_entries'),
        where('score', '>=', 0),
        orderBy('score', 'desc'),
        limit(25)
      );
      const snap = await getDocs(q);
      const list: LadderEntry[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        list.push({
          uid: String(d.uid || docSnap.id),
          username: String(d.username || 'Alpha'),
          avatarId: normalizeAvatarId(d.avatarId),
          packName: String(d.packName || 'Wild Pack'),
          season: normalizeSeason(d.season),
          daysSurvived: Number(d.daysSurvived || 0),
          blizzardsSurvived: Number(d.blizzardsSurvived || 0),
          knowledge: Number(d.knowledge || 0),
          mutationCount: Number(d.mutationCount || 0),
          pvpWins: Number(d.pvpWins || 0),
          score: Number(d.score || 0)
        });
      });
      this.ladderEntries = list;
      this.emitUpdate();
      return list;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  }

  async submitLadderScore(stats: {
    packName: string;
    season: string;
    daysSurvived: number;
    blizzardsSurvived: number;
    knowledge: number;
    mutationCount: number;
  }): Promise<{ ok: boolean; score?: number; error?: string }> {
    if (!this.user || !this.profile) {
      return { ok: false, error: 'Sign in to publish your pack to the Seasonal Survival Ladder.' };
    }
    const uid = this.user.uid;
    const path = `ladder_entries/${uid}`;
    const season = normalizeSeason(stats.season);
    const daysSurvived = Math.max(0, Math.min(100000, Math.round(stats.daysSurvived || 0)));
    const blizzardsSurvived = Math.max(0, Math.min(100000, Math.round(stats.blizzardsSurvived || 0)));
    const knowledge = Math.max(0, Math.min(1000000, Math.round(stats.knowledge || 0)));
    const mutationCount = Math.max(0, Math.min(500, Math.round(stats.mutationCount || 0)));
    const pvpWins = Math.max(0, Math.min(100000, Math.round(this.profile.wins || 0)));
    const score = Math.min(
      10000000,
      daysSurvived * 10 + blizzardsSurvived * 85 + knowledge * 2 + mutationCount * 40 + pvpWins * 120
    );

    const ref = doc(db, 'ladder_entries', uid);
    const cleanPack = sanitizeString(stats.packName, 36, this.profile.packName);
    const avatarId = this.getActiveAvatarId();
    try {
      const existing = await getDoc(ref);
      if (existing.exists()) {
        await updateDoc(ref, {
          username: this.profile.username,
          avatarId,
          packName: cleanPack,
          season,
          daysSurvived,
          blizzardsSurvived,
          knowledge,
          mutationCount,
          pvpWins,
          score,
          updatedAt: serverTimestamp()
        });
      } else {
        await setDoc(ref, {
          uid,
          username: this.profile.username,
          avatarId,
          packName: cleanPack,
          season,
          daysSurvived,
          blizzardsSurvived,
          knowledge,
          mutationCount,
          pvpWins,
          score,
          updatedAt: serverTimestamp()
        });
      }
      await this.updateProfileFields({
        packName: cleanPack,
        bestSeason: season,
        bestKnowledge: knowledge,
        mutationCount
      });
      await this.fetchLadder();
      return { ok: true, score };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  async fetchWorldTerritories(): Promise<TerritoryClaim[]> {
    if (!this.user) {
      this.worldTerritories = [];
      this.territoryEvents = [];
      this.myTerritory = null;
      return [];
    }
    const terrPath = 'world_territories';
    const eventsPath = 'territory_events';
    let claimsSnap;
    try {
      claimsSnap = await getDocs(query(collection(db, 'world_territories'), where('powerScore', '>=', 10), limit(100)));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, terrPath);
    }

    let events: TerritoryEvent[] = [];
    try {
      const evSnap = await getDocs(
        query(collection(db, 'territory_events'), where('createdAtMs', '>=', 0), orderBy('createdAtMs', 'desc'), limit(50))
      );
      evSnap.forEach((dSnap) => {
        const d = dSnap.data() as Record<string, unknown>;
        const giftRes = typeof d.giftRes === 'string' && d.giftRes ? sanitizeString(d.giftRes, 24) : undefined;
        const giftAmount = typeof d.giftAmount === 'number' && d.giftAmount > 0 ? Math.min(50, Math.round(d.giftAmount)) : undefined;
        events.push({
          id: String(d.id || dSnap.id),
          kind: normalizeTerritoryKind(d.kind),
          sectorId: String(d.sectorId || ''),
          actorUid: String(d.actorUid || ''),
          actorUsername: String(d.actorUsername || 'Alpha'),
          actorPackName: String(d.actorPackName || 'Pack'),
          actorPower: Number(d.actorPower || 100),
          targetUid: String(d.targetUid || ''),
          targetPackName: String(d.targetPackName || 'Pack'),
          outcome: normalizeTerritoryOutcome(d.outcome),
          spoilsNote: String(d.spoilsNote || ''),
          deltaIntegrity: Number(d.deltaIntegrity || 0),
          ...(giftRes ? { giftRes } : {}),
          ...(giftAmount ? { giftAmount } : {}),
          ...(typeof d.message === 'string' && d.message ? { message: sanitizeString(d.message, 160) } : {}),
          ...(typeof d.txNonce === 'string' && d.txNonce ? { txNonce: sanitizeString(d.txNonce, 64) } : {}),
          createdAtMs: Number(d.createdAtMs || 0)
        });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, eventsPath);
    }

    const latestRaidOnTarget = new Map<string, number>();
    for (const ev of events) {
      if (ev.kind === 'raid') {
        const prev = latestRaidOnTarget.get(ev.targetUid) || 0;
        if (ev.createdAtMs > prev) latestRaidOnTarget.set(ev.targetUid, ev.createdAtMs);
      }
      if (ev.actorUid === this.user.uid) {
        if (ev.kind === 'raid' && ev.createdAtMs > this.lastRaidAtMs) {
          this.lastRaidAtMs = ev.createdAtMs;
        } else if (ev.kind === 'skirmish' && ev.createdAtMs > this.lastSkirmishAtMs) {
          this.lastSkirmishAtMs = ev.createdAtMs;
        } else if (ev.kind === 'visit' && ev.createdAtMs > this.lastVisitAtMs) {
          this.lastVisitAtMs = ev.createdAtMs;
        } else if (ev.kind === 'alliance_gift' && ev.createdAtMs > this.lastGiftAtMs) {
          this.lastGiftAtMs = ev.createdAtMs;
        }
      }
    }

    const list: TerritoryClaim[] = [];
    claimsSnap.forEach((docSnap) => {
      const d = docSnap.data() as Record<string, unknown>;
      const ownerUid = String(d.ownerUid || '');
      const baseShield = Number(d.shieldUntilMs || 0);
      const raidTime = latestRaidOnTarget.get(ownerUid) || 0;
      const postRaidShield = raidTime > 0 ? raidTime + POST_RAID_SHIELD_MS : 0;
      list.push({
        id: String(d.id || docSnap.id),
        gx: Number(d.gx || 0),
        gy: Number(d.gy || 0),
        zone: String(d.zone || 'deep_woods'),
        ownerUid,
        ownerUsername: String(d.ownerUsername || 'Alpha'),
        avatarId: normalizeAvatarId(d.avatarId),
        packName: String(d.packName || 'Wild Pack'),
        packId: normalizePackId(d.packId),
        royalTitle: String(d.royalTitle || ''),
        powerScore: Number(d.powerScore || 100),
        defenseRating: Number(d.defenseRating || 100),
        fortify: Number(d.fortify || 0),
        shieldUntilMs: baseShield,
        effectiveShieldUntilMs: Math.max(baseShield, postRaidShield),
        movedAtMs: Number(d.movedAtMs || 0),
        wins: Number(d.wins || 0),
        raidsFended: Number(d.raidsFended || 0),
        territorySlots: Math.max(1, Math.min(6, Math.round(Number(d.territorySlots || 1)))),
        alliedUids: sanitizeUidList(d.alliedUids),
        bannerMotif: sanitizeString(d.bannerMotif || 'moon', 24, 'moon'),
        territoryColor: normalizeHexColor(d.territoryColor, '#4cc9b0'),
        participationMode: normalizeParticipationMode(d.participationMode),
        settlementTier: Math.max(1, Math.min(5, Math.round(Number(d.settlementTier || 1)))),
        specialty: sanitizeString(d.specialty || '', 32, 'Survival'),
        description: sanitizeString(d.description || '', 160, ''),
        population: Math.max(0, Math.min(40, Math.round(Number(d.population || 0)))),
        generations: Math.max(1, Math.min(999, Math.round(Number(d.generations || 1)))),
        dominion: Math.max(0, Math.min(100000, Math.round(Number(d.dominion || 0)))),
        foundedLabel: sanitizeString(d.foundedLabel || '', 40, ''),
        lastUpdatedMs: Number(d.lastUpdatedMs || 0),
        featuredWolvesJson: typeof d.featuredWolvesJson === 'string' ? d.featuredWolvesJson.slice(0, 2400) : '',
        defensiveSquadJson: typeof d.defensiveSquadJson === 'string' ? d.defensiveSquadJson.slice(0, 1800) : ''
      });
    });

    this.worldTerritories = list;
    this.territoryEvents = events;
    this.myTerritory = list.find((c) => c.ownerUid === this.user?.uid) || null;

    // Deliver unseen incoming visits/alliances/gifts/skirmishes/raids within the past 24h
    const now = Date.now();
    const myUid = this.user.uid;
    const recentIncoming = events
      .filter((ev) => ev.targetUid === myUid && now - ev.createdAtMs < 24 * 60 * 60 * 1000 && !this.seenTerritoryEventIds.has(ev.id))
      .slice(0, 8)
      .reverse();
    for (const ev of recentIncoming) {
      this.markTerritoryEventSeen(ev.id);
      window.dispatchEvent(new CustomEvent('awoo-territory-incoming', { detail: { kind: ev.kind, event: ev, fromSync: true } }));
    }

    this.emitUpdate();
    return list;
  }

  async claimWorldTerritory(input: {
    sectorId: string;
    gx: number;
    gy: number;
    zone: string;
    packName: string;
    packId?: string;
    royalTitle: string;
    powerScore: number;
    defenseRating: number;
    fortify: number;
    territorySlots?: number;
    alliedUids?: string[];
    bannerMotif?: string;
    territoryColor?: string;
    participationMode?: ParticipationMode;
    settlementTier?: number;
    specialty?: string;
    description?: string;
    population?: number;
    generations?: number;
    dominion?: number;
    foundedLabel?: string;
    featuredWolvesJson?: string;
    defensiveSquadJson?: string;
  }): Promise<{ ok: boolean; error?: string; claim?: TerritoryClaim }> {
    if (!this.user || !this.profile) {
      return { ok: false, error: 'Sign in required to claim a multiplayer territory.' };
    }
    if (!/^S_[0-9]+_[0-9]+$/.test(input.sectorId)) {
      return { ok: false, error: 'Invalid territory sector.' };
    }
    const uid = this.user.uid;
    const now = Date.now();
    const existingMine = this.myTerritory;
    const isSameSector = existingMine && existingMine.id === input.sectorId;

    if (existingMine && !isSameSector && now - (existingMine.movedAtMs || 0) < RELOCATE_COOLDOWN_MS) {
      const waitSec = Math.ceil((RELOCATE_COOLDOWN_MS - (now - existingMine.movedAtMs)) / 1000);
      return { ok: false, error: `Relocation cooldown active (${waitSec}s left before moving your settlement again).` };
    }

    const targetRef = doc(db, 'world_territories', input.sectorId);
    const path = `world_territories/${input.sectorId}`;
    const powerScore = Math.max(10, Math.min(5000, Math.round(input.powerScore || 100)));
    const defenseRating = Math.max(10, Math.min(5000, Math.round(input.defenseRating || 100)));
    const fortify = Math.max(0, Math.min(3, Math.round(input.fortify || 0)));
    const packName = sanitizeString(input.packName || this.localPackName, 36, this.profile.packName);
    const packId = normalizePackId(input.packId ?? existingMine?.packId);
    const royalTitle = sanitizeString(input.royalTitle || '', 48, '');
    const territorySlots = Math.max(1, Math.min(6, Math.round(input.territorySlots ?? existingMine?.territorySlots ?? 1)));
    const alliedUids = sanitizeUidList(input.alliedUids ?? existingMine?.alliedUids ?? []);
    const bannerMotif = sanitizeString(input.bannerMotif ?? existingMine?.bannerMotif ?? 'moon', 24, 'moon');
    const territoryColor = normalizeHexColor(input.territoryColor ?? existingMine?.territoryColor, '#e8b84b');
    const participationMode = normalizeParticipationMode(input.participationMode ?? existingMine?.participationMode ?? 'peaceful');
    const settlementTier = Math.max(1, Math.min(5, Math.round(input.settlementTier ?? existingMine?.settlementTier ?? 1)));
    const specialty = sanitizeString(input.specialty ?? existingMine?.specialty ?? 'Survival', 32, 'Survival');
    const description = sanitizeString(input.description ?? existingMine?.description ?? '', 160, '');
    const population = Math.max(0, Math.min(40, Math.round(input.population ?? existingMine?.population ?? 0)));
    const generations = Math.max(1, Math.min(999, Math.round(input.generations ?? existingMine?.generations ?? 1)));
    const dominion = Math.max(0, Math.min(100000, Math.round(input.dominion ?? existingMine?.dominion ?? 0)));
    const foundedLabel = sanitizeString(input.foundedLabel ?? existingMine?.foundedLabel ?? '', 40, '');
    const featuredWolvesJson = typeof input.featuredWolvesJson === 'string'
      ? input.featuredWolvesJson.slice(0, 2400)
      : (existingMine?.featuredWolvesJson || '').slice(0, 2400);
    const defensiveSquadJson = typeof input.defensiveSquadJson === 'string'
      ? input.defensiveSquadJson.slice(0, 1800)
      : (existingMine?.defensiveSquadJson || '').slice(0, 1800);

    const snapshotExtras: Record<string, unknown> = {
      territoryColor,
      participationMode,
      settlementTier,
      specialty,
      description,
      population,
      generations,
      dominion,
      foundedLabel,
      lastUpdatedMs: now,
      featuredWolvesJson,
      defensiveSquadJson
    };
    if (packId) snapshotExtras.packId = packId;

    try {
      const snap = await getDoc(targetRef);
      if (snap.exists() && String(snap.data()?.ownerUid || '') !== uid) {
        return { ok: false, error: 'That territory is already settled by another player pack.' };
      }

      const avatarId = this.getActiveAvatarId();
      if (snap.exists() && isSameSector) {
        await updateDoc(targetRef, {
          ownerUsername: this.profile.username,
          avatarId,
          packName,
          royalTitle,
          powerScore,
          defenseRating,
          fortify,
          territorySlots,
          alliedUids,
          bannerMotif,
          ...snapshotExtras,
          wins: Math.max(0, Math.min(100000, Math.round(this.profile.wins || 0))),
          updatedAt: serverTimestamp()
        });
      } else {
        const myExistingSnap = await getDocs(query(collection(db, 'world_territories'), where('ownerUid', '==', uid), limit(10)));
        const batch = writeBatch(db);
        myExistingSnap.forEach((oldDoc) => {
          if (oldDoc.id !== input.sectorId) {
            batch.delete(oldDoc.ref);
          }
        });
        const shieldUntilMs = existingMine
          ? Math.max(existingMine.shieldUntilMs || 0, now + 120 * 1000)
          : now + SETTLER_SHIELD_MS;
        batch.set(targetRef, {
          id: input.sectorId,
          gx: Math.max(0, Math.min(9, Math.round(input.gx))),
          gy: Math.max(0, Math.min(6, Math.round(input.gy))),
          zone: sanitizeString(input.zone, 24, 'deep_woods'),
          ownerUid: uid,
          ownerUsername: this.profile.username,
          avatarId,
          packName,
          royalTitle,
          powerScore,
          defenseRating,
          fortify,
          territorySlots,
          alliedUids,
          bannerMotif,
          ...snapshotExtras,
          shieldUntilMs,
          movedAtMs: now,
          wins: Math.max(0, Math.min(100000, Math.round(this.profile.wins || 0))),
          raidsFended: existingMine?.raidsFended || 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        await batch.commit();
      }

      this.sendWs({ type: 'territory:placed', sectorId: input.sectorId });
      await this.fetchWorldTerritories();
      return { ok: true, claim: this.myTerritory || undefined };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  async vacateWorldTerritory(): Promise<{ ok: boolean; error?: string }> {
    if (!this.user) return { ok: false, error: 'Sign in required.' };
    const path = 'world_territories';
    try {
      const myExistingSnap = await getDocs(query(collection(db, 'world_territories'), where('ownerUid', '==', this.user.uid), limit(10)));
      const batch = writeBatch(db);
      myExistingSnap.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      this.myTerritory = null;
      this.sendWs({ type: 'territory:placed', sectorId: '' });
      await this.fetchWorldTerritories();
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  isAlliedWith(target: TerritoryClaim | null | undefined): boolean {
    if (!this.user || !target) return false;
    const myUid = this.user.uid;
    const mineHas = (this.myTerritory?.alliedUids || []).includes(target.ownerUid);
    const theirsHas = (target.alliedUids || []).includes(myUid);
    return mineHas || theirsHas;
  }

  hasPendingAllianceWith(targetUid: string): boolean {
    if (!this.user || !targetUid) return false;
    const myUid = this.user.uid;
    const cutoff = Date.now() - 72 * 60 * 60 * 1000;
    for (const ev of this.territoryEvents) {
      if (ev.createdAtMs < cutoff) continue;
      const matchesPair =
        (ev.actorUid === myUid && ev.targetUid === targetUid) ||
        (ev.actorUid === targetUid && ev.targetUid === myUid);
      if (!matchesPair) continue;
      if (ev.kind === 'alliance_accept') return false;
      if (ev.kind === 'alliance_request') return true;
    }
    return false;
  }

  getIncomingAllianceRequests(): TerritoryEvent[] {
    if (!this.user) return [];
    const myUid = this.user.uid;
    const allies = new Set(this.myTerritory?.alliedUids || []);
    const seenActors = new Set<string>();
    const pending: TerritoryEvent[] = [];
    const cutoff = Date.now() - 72 * 60 * 60 * 1000;
    for (const ev of this.territoryEvents) {
      if (ev.createdAtMs < cutoff) continue;
      if (ev.kind === 'alliance_request' && ev.targetUid === myUid && !allies.has(ev.actorUid) && !seenActors.has(ev.actorUid)) {
        seenActors.add(ev.actorUid);
        pending.push(ev);
      }
    }
    return pending;
  }

  async syncAcceptedAllyUid(allyUid: string): Promise<void> {
    if (!this.user || !this.myTerritory || !/^[a-zA-Z0-9_-]{1,128}$/.test(allyUid) || allyUid === this.user.uid) return;
    const current = sanitizeUidList(this.myTerritory.alliedUids);
    if (current.includes(allyUid) || current.length >= MAX_ALLIED_PACKS) return;
    const nextAllies = [...current, allyUid];
    const path = `world_territories/${this.myTerritory.id}`;
    try {
      await updateDoc(doc(db, 'world_territories', this.myTerritory.id), {
        alliedUids: nextAllies,
        updatedAt: serverTimestamp()
      });
      this.myTerritory.alliedUids = nextAllies;
      this.emitUpdate();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  evaluateTerritoryFairness(target: TerritoryClaim, myPower: number): TerritoryFairnessCheck {
    const now = Date.now();
    const shieldRemainingSec = Math.max(0, Math.ceil((target.effectiveShieldUntilMs - now) / 1000));
    const safeMyPower = Math.max(10, myPower);
    const ratio = safeMyPower / Math.max(10, target.powerScore || 100);
    const isAllied = this.isAlliedWith(target);
    const fairBandLabel = isAllied
      ? 'Allied Pack'
      : ratio > FAIR_MAX_RATIO
        ? 'Too Strong (Fair Play Protected)'
        : ratio < FAIR_MIN_RATIO
          ? 'Too Weak (Dangerously Outmatched)'
          : ratio < 0.85
            ? 'Fair Match (Underdog Bonus)'
            : 'Fair Match';

    if (!this.user) {
      return {
        canVisit: false,
        visitReason: 'Sign in to visit player territories.',
        canAttack: false,
        attackReason: 'Sign in to raid player territories.',
        canSkirmish: false,
        skirmishReason: 'Sign in to run border skirmishes.',
        fairBandLabel,
        shieldRemainingSec,
        winChancePct: 50,
        skirmishWinChancePct: 50,
        isAllied: false
      };
    }
    if (target.ownerUid === this.user.uid) {
      return {
        canVisit: false,
        visitReason: 'Your own pack citadel.',
        canAttack: false,
        attackReason: 'Cannot attack your own territory.',
        canSkirmish: false,
        skirmishReason: 'Cannot skirmish your own territory.',
        fairBandLabel: 'Home Pack',
        shieldRemainingSec,
        winChancePct: 0,
        skirmishWinChancePct: 0,
        isAllied: false
      };
    }

    const visitWait = Math.max(0, Math.ceil((VISIT_COOLDOWN_MS - (now - this.lastVisitAtMs)) / 1000));
    const canVisit = visitWait <= 0;
    const visitReason = canVisit ? 'Send a friendly envoy with gifts.' : `Envoy resting (${visitWait}s cooldown).`;

    const raidWait = Math.max(0, Math.ceil((RAID_COOLDOWN_MS - (now - this.lastRaidAtMs)) / 1000));
    const skirmishWait = Math.max(0, Math.ceil((SKIRMISH_COOLDOWN_MS - (now - this.lastSkirmishAtMs)) / 1000));
    const underdogBonus = ratio < 1 ? Math.min(0.18, (1 - ratio) * 0.36) : 0;
    const attEff = safeMyPower * (1 + underdogBonus);
    const defEff = Math.max(20, target.defenseRating * 1.15 + target.fortify * 18);
    const winChancePct = Math.max(18, Math.min(82, Math.round((attEff / (attEff + defEff)) * 100)));
    const skirmishWinChancePct = Math.max(25, Math.min(78, Math.round((attEff / (attEff + Math.max(18, target.defenseRating))) * 100)));

    let canAttack = true;
    let attackReason = `Balanced border raid (~${winChancePct}% odds).`;
    let canSkirmish = true;
    let skirmishReason = `Light border skirmish (~${skirmishWinChancePct}% odds, no shield loss).`;

    if (isAllied) {
      canAttack = false;
      canSkirmish = false;
      attackReason = 'Allied packs cannot raid each other.';
      skirmishReason = 'Allied packs share safe borders.';
    } else if (target.participationMode === 'peaceful') {
      canAttack = false;
      canSkirmish = false;
      attackReason = 'Peaceful mode pack — visits, trades & friendly battles only.';
      skirmishReason = 'Peaceful mode pack — raids & skirmishes are locked.';
    } else if (shieldRemainingSec > 0) {
      canAttack = false;
      canSkirmish = false;
      const mins = Math.floor(shieldRemainingSec / 60);
      const secs = shieldRemainingSec % 60;
      attackReason = `Peace Shield active (${mins}m ${String(secs).padStart(2, '0')}s remaining).`;
      skirmishReason = attackReason;
    } else if (ratio > FAIR_MAX_RATIO) {
      canAttack = false;
      canSkirmish = false;
      attackReason = `Fair Play Guard: your power (${safeMyPower}) exceeds 1.75× target (${target.powerScore}).`;
      skirmishReason = attackReason;
    } else if (ratio < FAIR_MIN_RATIO) {
      canAttack = false;
      canSkirmish = false;
      attackReason = `Fair Play Guard: target (${target.powerScore}) is >2.2× stronger than your pack (${safeMyPower}).`;
      skirmishReason = attackReason;
    } else {
      if (raidWait > 0) {
        canAttack = false;
        attackReason = `War Party recovering (${raidWait}s raid cooldown).`;
      }
      if (skirmishWait > 0) {
        canSkirmish = false;
        skirmishReason = `Scouts recovering (${skirmishWait}s skirmish cooldown).`;
      }
    }

    return {
      canVisit,
      visitReason,
      canAttack,
      attackReason,
      canSkirmish,
      skirmishReason,
      fairBandLabel,
      shieldRemainingSec,
      winChancePct,
      skirmishWinChancePct,
      isAllied
    };
  }

  async sendTerritoryVisit(
    target: TerritoryClaim,
    envoy: { name: string; coatPrimary: string; coatSecondary: string; eyeColor: string; mutation: string },
    myPackStats: { packName: string; powerScore: number }
  ): Promise<{ ok: boolean; error?: string }> {
    if (!this.user || !this.profile) {
      return { ok: false, error: 'Sign in required to send an envoy visit.' };
    }
    const check = this.evaluateTerritoryFairness(target, myPackStats.powerScore);
    if (!check.canVisit) {
      return { ok: false, error: check.visitReason };
    }

    const now = Date.now();
    const id = `tev_${this.user.uid.slice(0, 6)}_${now.toString(36)}`;
    const path = `territory_events/${id}`;
    const actorPackName = sanitizeString(myPackStats.packName || this.localPackName, 36, this.profile.packName);
    const spoilsNote = sanitizeString(`${envoy.name} brought friendly herbs & berries to ${target.packName}.`, 140);

    try {
      await setDoc(doc(db, 'territory_events', id), {
        id,
        kind: 'visit',
        sectorId: target.id,
        actorUid: this.user.uid,
        actorUsername: this.profile.username,
        actorPackName,
        actorPower: Math.max(10, Math.min(5000, Math.round(myPackStats.powerScore || 100))),
        targetUid: target.ownerUid,
        targetPackName: sanitizeString(target.packName, 36, 'Wild Pack'),
        outcome: 'friendly',
        spoilsNote,
        deltaIntegrity: 4,
        createdAtMs: now,
        createdAt: serverTimestamp()
      });
      this.lastVisitAtMs = now;
      this.markTerritoryEventSeen(id);
      this.sendWs({
        type: 'territory:interact',
        eventId: id,
        kind: 'visit',
        sectorId: target.id,
        targetUid: target.ownerUid,
        actorPower: myPackStats.powerScore,
        outcome: 'friendly',
        spoilsNote,
        deltaIntegrity: 4,
        envoyName: envoy.name,
        coatPrimary: envoy.coatPrimary,
        coatSecondary: envoy.coatSecondary,
        eyeColor: envoy.eyeColor,
        mutation: envoy.mutation
      });
      await this.fetchWorldTerritories();
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  async proposePackAlliance(
    target: TerritoryClaim,
    myPackStats: { packName: string; powerScore: number }
  ): Promise<{ ok: boolean; error?: string }> {
    if (!this.user || !this.profile) {
      return { ok: false, error: 'Sign in required to propose a pack alliance.' };
    }
    if (!this.myTerritory) {
      return { ok: false, error: 'Place your pack territory on the map before proposing alliances.' };
    }
    if (target.ownerUid === this.user.uid) {
      return { ok: false, error: 'Cannot ally with your own pack.' };
    }
    if (this.isAlliedWith(target)) {
      return { ok: false, error: `Already allied with ${target.packName}.` };
    }
    if ((this.myTerritory.alliedUids || []).length >= MAX_ALLIED_PACKS) {
      return { ok: false, error: `Alliance limit reached (${MAX_ALLIED_PACKS} allied packs max).` };
    }
    if (this.hasPendingAllianceWith(target.ownerUid)) {
      return { ok: false, error: `An alliance proposal with ${target.packName} is already pending.` };
    }

    const now = Date.now();
    const id = `tea_${this.user.uid.slice(0, 6)}_${now.toString(36)}`;
    const path = `territory_events/${id}`;
    const actorPackName = sanitizeString(myPackStats.packName || this.localPackName, 36, this.profile.packName);
    const spoilsNote = sanitizeString(`${actorPackName} proposed a Pack Alliance Pact with ${target.packName}.`, 140);

    try {
      await setDoc(doc(db, 'territory_events', id), {
        id,
        kind: 'alliance_request',
        sectorId: target.id,
        actorUid: this.user.uid,
        actorUsername: this.profile.username,
        actorPackName,
        actorPower: Math.max(10, Math.min(5000, Math.round(myPackStats.powerScore || 100))),
        targetUid: target.ownerUid,
        targetPackName: sanitizeString(target.packName, 36, 'Wild Pack'),
        outcome: 'proposed',
        spoilsNote,
        deltaIntegrity: 2,
        createdAtMs: now,
        createdAt: serverTimestamp()
      });
      this.markTerritoryEventSeen(id);
      this.sendWs({
        type: 'territory:interact',
        eventId: id,
        kind: 'alliance_request',
        sectorId: target.id,
        targetUid: target.ownerUid,
        actorPower: myPackStats.powerScore,
        outcome: 'proposed',
        spoilsNote,
        deltaIntegrity: 2
      });
      await this.fetchWorldTerritories();
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  async acceptPackAlliance(
    targetUid: string,
    myPackStats: { packName: string; powerScore: number }
  ): Promise<{ ok: boolean; error?: string; targetPackName?: string }> {
    if (!this.user || !this.profile) {
      return { ok: false, error: 'Sign in required to accept an alliance.' };
    }
    if (!this.myTerritory) {
      return { ok: false, error: 'Place your pack territory on the map to seal alliances.' };
    }
    const targetClaim = this.worldTerritories.find((c) => c.ownerUid === targetUid);
    if (!targetClaim) {
      return { ok: false, error: 'The requesting pack does not currently hold a map sector.' };
    }
    if ((this.myTerritory.alliedUids || []).length >= MAX_ALLIED_PACKS) {
      return { ok: false, error: `Alliance limit reached (${MAX_ALLIED_PACKS} allied packs max).` };
    }

    await this.syncAcceptedAllyUid(targetUid);
    const now = Date.now();
    const id = `tey_${this.user.uid.slice(0, 6)}_${now.toString(36)}`;
    const path = `territory_events/${id}`;
    const actorPackName = sanitizeString(myPackStats.packName || this.localPackName, 36, this.profile.packName);
    const spoilsNote = sanitizeString(`${actorPackName} sealed an Alliance Pact with ${targetClaim.packName}!`, 140);

    try {
      await setDoc(doc(db, 'territory_events', id), {
        id,
        kind: 'alliance_accept',
        sectorId: targetClaim.id,
        actorUid: this.user.uid,
        actorUsername: this.profile.username,
        actorPackName,
        actorPower: Math.max(10, Math.min(5000, Math.round(myPackStats.powerScore || 100))),
        targetUid: targetClaim.ownerUid,
        targetPackName: sanitizeString(targetClaim.packName, 36, 'Wild Pack'),
        outcome: 'allied',
        spoilsNote,
        deltaIntegrity: 5,
        createdAtMs: now,
        createdAt: serverTimestamp()
      });
      this.markTerritoryEventSeen(id);
      this.sendWs({
        type: 'territory:interact',
        eventId: id,
        kind: 'alliance_accept',
        sectorId: targetClaim.id,
        targetUid: targetClaim.ownerUid,
        actorPower: myPackStats.powerScore,
        outcome: 'allied',
        spoilsNote,
        deltaIntegrity: 5
      });
      await this.fetchWorldTerritories();
      return { ok: true, targetPackName: targetClaim.packName };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  async breakPackAlliance(targetUid: string): Promise<{ ok: boolean; error?: string }> {
    if (!this.user || !this.myTerritory) {
      return { ok: false, error: 'You must hold a territory to manage alliances.' };
    }
    const nextAllies = sanitizeUidList(this.myTerritory.alliedUids).filter((id) => id !== targetUid);
    const path = `world_territories/${this.myTerritory.id}`;
    try {
      await updateDoc(doc(db, 'world_territories', this.myTerritory.id), {
        alliedUids: nextAllies,
        updatedAt: serverTimestamp()
      });
      this.myTerritory.alliedUids = nextAllies;
      this.sendWs({ type: 'territory:placed', sectorId: this.myTerritory.id });
      await this.fetchWorldTerritories();
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async sendAllianceGift(
    target: TerritoryClaim,
    giftRes: string,
    giftAmount: number,
    myPackStats: { packName: string; powerScore: number }
  ): Promise<{ ok: boolean; error?: string }> {
    if (!this.user || !this.profile) {
      return { ok: false, error: 'Sign in required to send a care package.' };
    }
    if (target.ownerUid === this.user.uid) {
      return { ok: false, error: 'Cannot send a care package to your own sector.' };
    }
    if (!ALLOWED_GIFT_RESOURCES.has(giftRes)) {
      return { ok: false, error: 'Unsupported care package resource.' };
    }
    const cleanAmt = Math.max(1, Math.min(50, Math.round(giftAmount || 0)));
    const now = Date.now();
    const wait = Math.max(0, Math.ceil((GIFT_COOLDOWN_MS - (now - this.lastGiftAtMs)) / 1000));
    if (wait > 0) {
      return { ok: false, error: `Courier recovering (${wait}s cooldown before next care package).` };
    }

    const id = `teg_${this.user.uid.slice(0, 6)}_${now.toString(36)}`;
    const path = `territory_events/${id}`;
    const actorPackName = sanitizeString(myPackStats.packName || this.localPackName, 36, this.profile.packName);
    const spoilsNote = sanitizeString(`${actorPackName} sent ${cleanAmt} ${giftRes} care package to ${target.packName}.`, 140);

    try {
      await setDoc(doc(db, 'territory_events', id), {
        id,
        kind: 'alliance_gift',
        sectorId: target.id,
        actorUid: this.user.uid,
        actorUsername: this.profile.username,
        actorPackName,
        actorPower: Math.max(10, Math.min(5000, Math.round(myPackStats.powerScore || 100))),
        targetUid: target.ownerUid,
        targetPackName: sanitizeString(target.packName, 36, 'Wild Pack'),
        outcome: 'gift_sent',
        spoilsNote,
        deltaIntegrity: 3,
        giftRes,
        giftAmount: cleanAmt,
        createdAtMs: now,
        createdAt: serverTimestamp()
      });
      this.lastGiftAtMs = now;
      this.markTerritoryEventSeen(id);
      this.sendWs({
        type: 'territory:interact',
        eventId: id,
        kind: 'alliance_gift',
        sectorId: target.id,
        targetUid: target.ownerUid,
        actorPower: myPackStats.powerScore,
        outcome: 'gift_sent',
        spoilsNote,
        deltaIntegrity: 3,
        giftRes,
        giftAmount: cleanAmt
      });
      await this.fetchWorldTerritories();
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  async launchBorderSkirmish(
    target: TerritoryClaim,
    myPackStats: { packName: string; powerScore: number },
    champion: { name: string; coatPrimary: string; coatSecondary: string; eyeColor: string; mutation: string }
  ): Promise<{ ok: boolean; error?: string; won?: boolean; winChancePct?: number; spoilsNote?: string }> {
    if (!this.user || !this.profile) {
      return { ok: false, error: 'Sign in required to launch a border skirmish.' };
    }
    const check = this.evaluateTerritoryFairness(target, myPackStats.powerScore);
    if (!check.canSkirmish) {
      return { ok: false, error: check.skirmishReason };
    }

    const now = Date.now();
    const won = Math.random() * 100 < check.skirmishWinChancePct;
    const outcome = won ? 'skirmish_win' : 'skirmish_repelled';
    const deltaIntegrity = won ? -5 : 3;
    const actorPackName = sanitizeString(myPackStats.packName || this.localPackName, 36, this.profile.packName);
    const spoilsNote = sanitizeString(
      won
        ? `${champion.name} won a light border clash vs ${target.packName} (+2 Knowledge, +1 Bone).`
        : `${target.packName}'s patrols drove back ${champion.name}'s skirmishers cleanly.`,
      140
    );

    const id = `tes_${this.user.uid.slice(0, 6)}_${now.toString(36)}`;
    const path = `territory_events/${id}`;
    try {
      await setDoc(doc(db, 'territory_events', id), {
        id,
        kind: 'skirmish',
        sectorId: target.id,
        actorUid: this.user.uid,
        actorUsername: this.profile.username,
        actorPackName,
        actorPower: Math.max(10, Math.min(5000, Math.round(myPackStats.powerScore || 100))),
        targetUid: target.ownerUid,
        targetPackName: sanitizeString(target.packName, 36, 'Wild Pack'),
        outcome,
        spoilsNote,
        deltaIntegrity,
        createdAtMs: now,
        createdAt: serverTimestamp()
      });

      this.lastSkirmishAtMs = now;
      this.markTerritoryEventSeen(id);
      this.sendWs({
        type: 'territory:interact',
        eventId: id,
        kind: 'skirmish',
        sectorId: target.id,
        targetUid: target.ownerUid,
        actorPower: myPackStats.powerScore,
        outcome,
        spoilsNote,
        deltaIntegrity,
        envoyName: champion.name,
        coatPrimary: champion.coatPrimary,
        coatSecondary: champion.coatSecondary,
        eyeColor: champion.eyeColor,
        mutation: champion.mutation
      });
      await this.fetchWorldTerritories();
      return { ok: true, won, winChancePct: check.skirmishWinChancePct, spoilsNote };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  async launchTerritoryRaid(
    target: TerritoryClaim,
    myPackStats: { packName: string; powerScore: number },
    raider: { name: string; coatPrimary: string; coatSecondary: string; eyeColor: string; mutation: string }
  ): Promise<{ ok: boolean; error?: string; won?: boolean; winChancePct?: number; spoilsNote?: string }> {
    if (!this.user || !this.profile) {
      return { ok: false, error: 'Sign in required to launch a fair territory raid.' };
    }
    const check = this.evaluateTerritoryFairness(target, myPackStats.powerScore);
    if (!check.canAttack) {
      return { ok: false, error: check.attackReason };
    }

    const now = Date.now();
    const won = Math.random() * 100 < check.winChancePct;
    const outcome = won ? 'victory' : 'repelled';
    const deltaIntegrity = won ? -10 : 5;
    const actorPackName = sanitizeString(myPackStats.packName || this.localPackName, 36, this.profile.packName);
    const spoilsNote = sanitizeString(
      won
        ? `${actorPackName} raided ${target.packName}'s border cache (+2 Jerky, +1 Flint, +10 Knowledge).`
        : `${target.packName}'s Watchtower & Wardens repelled ${actorPackName}'s raiders!`,
      140
    );

    const id = `ter_${this.user.uid.slice(0, 6)}_${now.toString(36)}`;
    const path = `territory_events/${id}`;
    try {
      await setDoc(doc(db, 'territory_events', id), {
        id,
        kind: 'raid',
        sectorId: target.id,
        actorUid: this.user.uid,
        actorUsername: this.profile.username,
        actorPackName,
        actorPower: Math.max(10, Math.min(5000, Math.round(myPackStats.powerScore || 100))),
        targetUid: target.ownerUid,
        targetPackName: sanitizeString(target.packName, 36, 'Wild Pack'),
        outcome,
        spoilsNote,
        deltaIntegrity,
        createdAtMs: now,
        createdAt: serverTimestamp()
      });

      // Fair play: launching a raid forfeits your own territory's Peace Shield and records wins
      if (this.myTerritory) {
        const nextWins = won ? (this.myTerritory.wins || 0) + 1 : this.myTerritory.wins || 0;
        await updateDoc(doc(db, 'world_territories', this.myTerritory.id), {
          shieldUntilMs: 0,
          wins: nextWins,
          updatedAt: serverTimestamp()
        }).catch(() => undefined);
      }
      if (won) {
        await this.updateProfileFields({ wins: (this.profile.wins || 0) + 1 }).catch(() => undefined);
      }

      this.lastRaidAtMs = now;
      this.markTerritoryEventSeen(id);
      this.sendWs({
        type: 'territory:interact',
        eventId: id,
        kind: 'raid',
        sectorId: target.id,
        targetUid: target.ownerUid,
        actorPower: myPackStats.powerScore,
        outcome,
        spoilsNote,
        deltaIntegrity,
        envoyName: raider.name,
        coatPrimary: raider.coatPrimary,
        coatSecondary: raider.coatSecondary,
        eyeColor: raider.eyeColor,
        mutation: raider.mutation
      });
      await this.fetchWorldTerritories();
      return { ok: true, won, winChancePct: check.winChancePct, spoilsNote };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  }

  async sendPawprint(
    target: TerritoryClaim,
    reaction: string,
    myPackStats: { packName: string; powerScore: number }
  ): Promise<{ ok: boolean; error?: string }> {
    if (!this.user || !this.profile) return { ok: false, error: 'Sign in required to leave a pawprint.' };
    if (target.ownerUid === this.user.uid) return { ok: false, error: 'Cannot sign your own guestbook.' };
    const cleanMsg = sanitizeString(reaction, 120, 'Howled in greeting!');
    const now = Date.now();
    const id = `tew_${this.user.uid.slice(0, 6)}_${now.toString(36)}`;
    const actorPackName = sanitizeString(myPackStats.packName || this.localPackName, 36, this.profile.packName);
    const spoilsNote = sanitizeString(`${actorPackName} left a pawprint at ${target.packName}: "${cleanMsg}"`, 140);
    try {
      await setDoc(doc(db, 'territory_events', id), {
        id,
        kind: 'pawprint',
        sectorId: target.id,
        actorUid: this.user.uid,
        actorUsername: this.profile.username,
        actorPackName,
        actorPower: Math.max(10, Math.min(5000, Math.round(myPackStats.powerScore || 100))),
        targetUid: target.ownerUid,
        targetPackName: sanitizeString(target.packName, 36, 'Wild Pack'),
        outcome: 'pawprint_left',
        spoilsNote,
        deltaIntegrity: 1,
        message: cleanMsg,
        txNonce: `paw_${this.user.uid.slice(0, 6)}_${now.toString(36)}`,
        createdAtMs: now,
        createdAt: serverTimestamp()
      });
      this.markTerritoryEventSeen(id);
      this.sendWs({ type: 'territory:interact', eventId: id, kind: 'pawprint', sectorId: target.id, targetUid: target.ownerUid, outcome: 'pawprint_left', spoilsNote, deltaIntegrity: 1, message: cleanMsg });
      await this.fetchWorldTerritories();
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `territory_events/${id}`);
    }
  }

  async sendCourtshipRequest(
    target: TerritoryClaim,
    wolfInfo: { name: string; trait: string },
    myPackStats: { packName: string; powerScore: number }
  ): Promise<{ ok: boolean; error?: string }> {
    if (!this.user || !this.profile) return { ok: false, error: 'Sign in required to propose interpack courtship.' };
    if (target.ownerUid === this.user.uid) return { ok: false, error: 'Cannot propose courtship to your own pack.' };
    const now = Date.now();
    const id = `tec_${this.user.uid.slice(0, 6)}_${now.toString(36)}`;
    const actorPackName = sanitizeString(myPackStats.packName || this.localPackName, 36, this.profile.packName);
    const cleanMsg = sanitizeString(`${wolfInfo.name} (${wolfInfo.trait}) seeks interpack courtship with ${target.packName}.`, 160);
    const spoilsNote = sanitizeString(cleanMsg, 140);
    try {
      await setDoc(doc(db, 'territory_events', id), {
        id,
        kind: 'courtship_request',
        sectorId: target.id,
        actorUid: this.user.uid,
        actorUsername: this.profile.username,
        actorPackName,
        actorPower: Math.max(10, Math.min(5000, Math.round(myPackStats.powerScore || 100))),
        targetUid: target.ownerUid,
        targetPackName: sanitizeString(target.packName, 36, 'Wild Pack'),
        outcome: 'courtship_sent',
        spoilsNote,
        deltaIntegrity: 2,
        message: cleanMsg,
        txNonce: `crt_${now.toString(36)}`,
        createdAtMs: now,
        createdAt: serverTimestamp()
      });
      this.markTerritoryEventSeen(id);
      this.sendWs({ type: 'territory:interact', eventId: id, kind: 'courtship_request', sectorId: target.id, targetUid: target.ownerUid, outcome: 'courtship_sent', spoilsNote, deltaIntegrity: 2, message: cleanMsg });
      await this.fetchWorldTerritories();
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `territory_events/${id}`);
    }
  }

  async sendTreatyOffer(
    target: TerritoryClaim,
    treatyName: string,
    myPackStats: { packName: string; powerScore: number }
  ): Promise<{ ok: boolean; error?: string }> {
    if (!this.user || !this.profile) return { ok: false, error: 'Sign in required to propose a treaty.' };
    if (target.ownerUid === this.user.uid) return { ok: false, error: 'Cannot sign a treaty with yourself.' };
    const now = Date.now();
    const id = `tet_${this.user.uid.slice(0, 6)}_${now.toString(36)}`;
    const actorPackName = sanitizeString(myPackStats.packName || this.localPackName, 36, this.profile.packName);
    const cleanTreaty = sanitizeString(treatyName, 80, 'Non-Aggression Pact');
    const spoilsNote = sanitizeString(`${actorPackName} proposed "${cleanTreaty}" to ${target.packName}.`, 140);
    try {
      await setDoc(doc(db, 'territory_events', id), {
        id,
        kind: 'treaty_offer',
        sectorId: target.id,
        actorUid: this.user.uid,
        actorUsername: this.profile.username,
        actorPackName,
        actorPower: Math.max(10, Math.min(5000, Math.round(myPackStats.powerScore || 100))),
        targetUid: target.ownerUid,
        targetPackName: sanitizeString(target.packName, 36, 'Wild Pack'),
        outcome: 'treaty_signed',
        spoilsNote,
        deltaIntegrity: 2,
        message: cleanTreaty,
        txNonce: `trt_${now.toString(36)}`,
        createdAtMs: now,
        createdAt: serverTimestamp()
      });
      this.markTerritoryEventSeen(id);
      this.sendWs({ type: 'territory:interact', eventId: id, kind: 'treaty_offer', sectorId: target.id, targetUid: target.ownerUid, outcome: 'treaty_signed', spoilsNote, deltaIntegrity: 2, message: cleanTreaty });
      await this.fetchWorldTerritories();
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `territory_events/${id}`);
    }
  }

  async sendAsyncTradeOffer(
    target: TerritoryClaim,
    giveRes: string,
    giveAmt: number,
    wantNote: string,
    myPackStats: { packName: string; powerScore: number }
  ): Promise<{ ok: boolean; error?: string }> {
    if (!this.user || !this.profile) return { ok: false, error: 'Sign in required to propose a trade.' };
    if (!ALLOWED_GIFT_RESOURCES.has(giveRes)) return { ok: false, error: 'Unsupported trade resource.' };
    const cleanAmt = Math.max(1, Math.min(50, Math.round(giveAmt || 1)));
    const now = Date.now();
    const id = `ted_${this.user.uid.slice(0, 6)}_${now.toString(36)}`;
    const actorPackName = sanitizeString(myPackStats.packName || this.localPackName, 36, this.profile.packName);
    const cleanWant = sanitizeString(wantNote, 60, 'Fair exchange');
    const spoilsNote = sanitizeString(`${actorPackName} offered ${cleanAmt} ${giveRes} for ${cleanWant} (${target.packName}).`, 140);
    try {
      await setDoc(doc(db, 'territory_events', id), {
        id,
        kind: 'trade_offer',
        sectorId: target.id,
        actorUid: this.user.uid,
        actorUsername: this.profile.username,
        actorPackName,
        actorPower: Math.max(10, Math.min(5000, Math.round(myPackStats.powerScore || 100))),
        targetUid: target.ownerUid,
        targetPackName: sanitizeString(target.packName, 36, 'Wild Pack'),
        outcome: 'trade_open',
        spoilsNote,
        deltaIntegrity: 0,
        giftRes: giveRes,
        giftAmount: cleanAmt,
        message: cleanWant,
        txNonce: `trd_${now.toString(36)}`,
        createdAtMs: now,
        createdAt: serverTimestamp()
      });
      this.markTerritoryEventSeen(id);
      this.sendWs({ type: 'territory:interact', eventId: id, kind: 'trade_offer', sectorId: target.id, targetUid: target.ownerUid, outcome: 'trade_open', spoilsNote, deltaIntegrity: 0, giftRes: giveRes, giftAmount: cleanAmt, message: cleanWant });
      await this.fetchWorldTerritories();
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `territory_events/${id}`);
    }
  }

  async launchFriendlyBattle(
    target: TerritoryClaim,
    myPackStats: { packName: string; powerScore: number }
  ): Promise<{ ok: boolean; error?: string; won?: boolean; oddsPct?: number; spoilsNote?: string }> {
    if (!this.user || !this.profile) return { ok: false, error: 'Sign in required for a friendly spar.' };
    if (target.ownerUid === this.user.uid) return { ok: false, error: 'Cannot spar your own pack.' };
    const myPwr = Math.max(10, myPackStats.powerScore || 100);
    const defPwr = Math.max(10, target.defenseRating || 100);
    const oddsPct = Math.max(20, Math.min(80, Math.round((myPwr / (myPwr + defPwr)) * 100)));
    const won = Math.random() * 100 < oddsPct;
    const now = Date.now();
    const id = `tef_${this.user.uid.slice(0, 6)}_${now.toString(36)}`;
    const actorPackName = sanitizeString(myPackStats.packName || this.localPackName, 36, this.profile.packName);
    const spoilsNote = sanitizeString(
      won
        ? `${actorPackName} won a friendly spar against ${target.packName}'s defenders (no injuries, +5 Dominion).`
        : `${target.packName}'s defenders held steady in a friendly spar (no injuries, +2 Dominion).`,
      140
    );
    try {
      await setDoc(doc(db, 'territory_events', id), {
        id,
        kind: 'friendly_battle',
        sectorId: target.id,
        actorUid: this.user.uid,
        actorUsername: this.profile.username,
        actorPackName,
        actorPower: Math.max(10, Math.min(5000, Math.round(myPwr))),
        targetUid: target.ownerUid,
        targetPackName: sanitizeString(target.packName, 36, 'Wild Pack'),
        outcome: won ? 'friendly_win' : 'friendly_loss',
        spoilsNote,
        deltaIntegrity: 0,
        message: 'Friendly sparring match — zero risk.',
        txNonce: `frb_${now.toString(36)}`,
        createdAtMs: now,
        createdAt: serverTimestamp()
      });
      this.markTerritoryEventSeen(id);
      this.sendWs({ type: 'territory:interact', eventId: id, kind: 'friendly_battle', sectorId: target.id, targetUid: target.ownerUid, outcome: won ? 'friendly_win' : 'friendly_loss', spoilsNote, deltaIntegrity: 0 });
      await this.fetchWorldTerritories();
      return { ok: true, won, oddsPct, spoilsNote };
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `territory_events/${id}`);
    }
  }

  async savePackSlotToCloud(slot: {
    packId: string;
    packName: string;
    population: number;
    visibility: 'public' | 'dormant' | 'private';
    settlementTier: number;
    foundedLabel?: string;
    savePayload: string;
  }): Promise<{ ok: boolean; error?: string }> {
    if (!this.user) return { ok: false, error: 'Sign in first to sync pack slots to the cloud.' };
    const cleanPackId = normalizePackId(slot.packId);
    if (!cleanPackId) return { ok: false, error: 'Invalid permanent pack ID.' };
    if (!slot.savePayload || slot.savePayload.length < 2 || slot.savePayload.length > 245000) {
      return { ok: false, error: 'Pack save exceeds cloud slot size limit.' };
    }
    const path = `users/${this.user.uid}/packs/${cleanPackId}`;
    const ref = doc(db, 'users', this.user.uid, 'packs', cleanPackId);
    try {
      await setDoc(ref, {
        packId: cleanPackId,
        uid: this.user.uid,
        packName: sanitizeString(slot.packName, 36, 'Pack'),
        population: Math.max(0, Math.min(40, Math.round(slot.population || 0))),
        visibility: slot.visibility === 'public' || slot.visibility === 'dormant' ? slot.visibility : 'private',
        settlementTier: Math.max(1, Math.min(5, Math.round(slot.settlementTier || 1))),
        foundedLabel: sanitizeString(slot.foundedLabel || '', 40, ''),
        savePayload: slot.savePayload,
        updatedAt: serverTimestamp()
      });
      return { ok: true };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  async listPackSlotsFromCloud(): Promise<PackSlotMeta[]> {
    if (!this.user) return [];
    const path = `users/${this.user.uid}/packs`;
    try {
      const snap = await getDocs(query(collection(db, 'users', this.user.uid, 'packs'), limit(12)));
      const out: PackSlotMeta[] = [];
      snap.forEach((docSnap) => {
        const d = docSnap.data() as Record<string, unknown>;
        out.push({
          packId: String(d.packId || docSnap.id),
          uid: String(d.uid || this.user?.uid || ''),
          packName: String(d.packName || 'Unnamed Pack'),
          population: Number(d.population || 0),
          visibility: d.visibility === 'public' || d.visibility === 'dormant' ? d.visibility : 'private',
          settlementTier: Math.max(1, Math.min(5, Math.round(Number(d.settlementTier || 1)))),
          foundedLabel: String(d.foundedLabel || ''),
          savePayload: typeof d.savePayload === 'string' ? d.savePayload : undefined,
          updatedAt: d.updatedAt
        });
      });
      return out;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  }

  private connectWs(): void {
    if (typeof window === 'undefined') return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws`;
    const sock = new WebSocket(wsUrl);
    this.ws = sock;

    sock.addEventListener('open', () => {
      this.wsConnected = true;
      this.identifyWs();
      this.emitUpdate();
    });

    sock.addEventListener('message', (ev) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');
      if (type === 'chat:history') {
        this.chatMessages = Array.isArray(msg.messages) ? (msg.messages as ChatMessage[]) : [];
        this.emitUpdate();
      } else if (type === 'chat:message') {
        const m = msg.message as ChatMessage | undefined;
        if (m) {
          this.chatMessages.push(m);
          if (this.chatMessages.length > 60) this.chatMessages.shift();
          this.unreadChat += 1;
          this.emitUpdate();
        }
      } else if (type === 'trade:updated') {
        const messageId = String(msg.messageId || '');
        const trade = msg.trade as ChatMessage['trade'] | undefined;
        const found = this.chatMessages.find((c) => c.id === messageId);
        if (found && trade) {
          found.trade = trade;
          this.emitUpdate();
        }
      } else if (type === 'trade:execute') {
        window.dispatchEvent(new CustomEvent('awoo-trade-execute', { detail: msg }));
      } else if (type === 'lobby:sync') {
        this.onlineUsers = Array.isArray(msg.online) ? (msg.online as OnlinePresence[]) : [];
        this.pvpRooms = Array.isArray(msg.rooms) ? (msg.rooms as PvpRoomSummary[]) : [];
        this.emitUpdate();
      } else if (type === 'pvp:state') {
        const room = msg.room as PvpRoomState | undefined;
        if (room) {
          this.activePvpRoom = room;
          if (room.status === 'ended' && room.id !== this.lastRecordedRoomEndId) {
            this.lastRecordedRoomEndId = room.id;
            const myUid = this.getActiveUid();
            const mySide = room.hostUid === myUid ? 'host' : room.guestUid === myUid ? 'guest' : null;
            const won = mySide !== null && room.winnerSide === mySide;
            if (won && this.user && this.profile) {
              void this.updateProfileFields({ wins: (this.profile.wins || 0) + 1 });
            }
            window.dispatchEvent(new CustomEvent('awoo-pvp-end', { detail: { room, won, mySide } }));
          }
          this.emitUpdate();
        }
      } else if (type === 'territory:refresh') {
        if (this.user) {
          void this.fetchWorldTerritories();
        }
      } else if (type === 'territory:incoming') {
        const ev = msg.event as (TerritoryEvent & {
          coatPrimary?: string;
          coatSecondary?: string;
          eyeColor?: string;
          mutation?: string;
          envoyName?: string;
        }) | undefined;
        if (ev && ev.id && !this.seenTerritoryEventIds.has(ev.id)) {
          this.markTerritoryEventSeen(ev.id);
          window.dispatchEvent(new CustomEvent('awoo-territory-incoming', {
            detail: { kind: ev.kind, event: ev, fromSync: false }
          }));
        }
      }
    });

    sock.addEventListener('close', () => {
      this.wsConnected = false;
      this.ws = null;
      this.emitUpdate();
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => this.connectWs(), 2500);
    });

    sock.addEventListener('error', () => {
      sock.close();
    });
  }

  private sendWs(payload: Record<string, unknown>): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(payload));
    return true;
  }

  async identifyWs(): Promise<void> {
    let idToken = '';
    if (this.user) {
      try {
        idToken = await this.user.getIdToken();
      } catch {
        idToken = '';
      }
    }
    this.sendWs({
      type: 'auth:identify',
      uid: this.getActiveUid(),
      idToken,
      username: this.getActiveUsername(),
      packName: this.getActivePackName(),
      avatarId: this.getActiveAvatarId()
    });
  }

  clearUnreadChat(): void {
    if (this.unreadChat !== 0) {
      this.unreadChat = 0;
      this.emitUpdate();
    }
  }

  sendChatMessage(text: string): boolean {
    const clean = sanitizeString(text, 240);
    if (!clean) return false;
    return this.sendWs({ type: 'chat:send', text: clean });
  }

  createTradeOffer(giveRes: string, giveAmt: number, wantRes: string, wantAmt: number): boolean {
    return this.sendWs({ type: 'trade:create', giveRes, giveAmt, wantRes, wantAmt });
  }

  acceptTradeOffer(tradeId: string): boolean {
    return this.sendWs({ type: 'trade:accept', tradeId });
  }

  createPvpRoom(mode: 'forest_race' | 'totem_siege', wolves: unknown[]): boolean {
    this.lastRecordedRoomEndId = null;
    return this.sendWs({
      type: 'pvp:create',
      mode,
      packName: this.getActivePackName(),
      wolves
    });
  }

  sharePvpRoom(): boolean {
    return this.sendWs({ type: 'pvp:share' });
  }

  joinPvpRoom(roomId: string, wolves: unknown[]): boolean {
    this.lastRecordedRoomEndId = null;
    return this.sendWs({
      type: 'pvp:join',
      roomId,
      packName: this.getActivePackName(),
      wolves
    });
  }

  sendPvpOrder(wolfId: number, action: string, x?: number, y?: number): boolean {
    return this.sendWs({ type: 'pvp:order', wolfId, action, x, y });
  }

  leavePvpRoom(): void {
    this.sendWs({ type: 'pvp:leave' });
    this.activePvpRoom = null;
    this.emitUpdate();
  }
}

export const onlineService = new AwooOnlineService();

declare global {
  interface Window {
    AWOO_ONLINE: AwooOnlineService;
  }
}

window.AWOO_ONLINE = onlineService;
