import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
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
  serverTimestamp
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export type SeasonName = 'Spring' | 'Summer' | 'Autumn' | 'Winter';
export type RarityTier = 'Common' | 'Uncommon' | 'Rare' | 'Mythic';

export interface UserProfile {
  uid: string;
  username: string;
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

function sanitizeString(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen) || fallback;
}

function sanitizeUsername(raw: string, fallbackUid: string): string {
  const cleaned = sanitizeString(raw, 24);
  if (cleaned.length >= 2) return cleaned;
  return `Wolf_${fallbackUid.slice(0, 5)}`;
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
    return 'Email/Password sign-in is disabled in Firebase Console. Enable Email/Password under Authentication -> Sign-in method, or use Continue with Google below.';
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
  if (code === 'auth/popup-closed-by-user') {
    return 'Google Sign-In window was closed before completing.';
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

  wsConnected = false;
  onlineUsers: OnlinePresence[] = [];
  chatMessages: ChatMessage[] = [];
  unreadChat = 0;
  pvpRooms: PvpRoomSummary[] = [];
  activePvpRoom: PvpRoomState | null = null;
  studListings: StudListing[] = [];
  ladderEntries: LadderEntry[] = [];

  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingUsername: string | null = null;
  private localPackName = 'Hollow Creek Pack';
  private guestId: string;
  private lastRecordedRoomEndId: string | null = null;

  constructor() {
    this.guestId = this.getOrCreateGuestId();
    this.initAuth();
    this.connectWs();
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

  private initAuth(): void {
    onAuthStateChanged(auth, async (u) => {
      this.user = u;
      this.authReady = true;
      if (u) {
        try {
          await this.ensureUserProfile(u, this.pendingUsername || undefined);
          this.pendingUsername = null;
          await Promise.allSettled([this.fetchStudMarket(), this.fetchLadder()]);
        } catch (err) {
          console.warn('Profile sync warning:', err);
        }
      } else {
        this.profile = null;
      }
      this.identifyWs();
      this.emitUpdate();
    });
  }

  private async ensureUserProfile(u: User, chosenUsername?: string): Promise<UserProfile> {
    const userPath = `users/${u.uid}`;
    const userRef = doc(db, 'users', u.uid);
    const privPath = `users/${u.uid}/private/info`;
    const privRef = doc(db, 'users', u.uid, 'private', 'info');

    try {
      const snap = await getDoc(userRef);
      const email = sanitizeString(u.email || `${u.uid}@awoo.local`, 120, `${u.uid}@awoo.local`);
      const today = todayKey();

      if (!snap.exists()) {
        const defaultName = chosenUsername || u.displayName || email.split('@')[0] || `Wolf_${u.uid.slice(0, 5)}`;
        const username = sanitizeUsername(defaultName, u.uid);
        const packName = sanitizeString(this.localPackName, 36, 'Hollow Creek Pack');

        const newProfileDoc = {
          uid: u.uid,
          username,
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
        };
        await setDoc(userRef, newProfileDoc);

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
          handleFirestoreError(privErr, OperationType.WRITE, privPath);
        }

        this.profile = {
          uid: u.uid,
          username,
          packName,
          hoardTitle: 'Wandering Pack',
          wins: 0,
          bestSeason: 'Spring',
          bestKnowledge: 0,
          mutationCount: 0,
          gatherTurnsLeft: 5,
          lastGatherDate: today
        };
        return this.profile;
      }

      const data = snap.data() as Record<string, unknown>;
      const turnsReset = data.lastGatherDate !== today;
      const profile: UserProfile = {
        uid: u.uid,
        username: sanitizeUsername(String(data.username || ''), u.uid),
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
        await updateDoc(userRef, {
          gatherTurnsLeft: 5,
          lastGatherDate: today,
          updatedAt: serverTimestamp()
        });
      }

      this.profile = profile;
      return profile;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, userPath);
    }
  }

  setLocalPackContext(packName: string): void {
    const cleaned = sanitizeString(packName, 36, 'Hollow Creek Pack');
    if (cleaned !== this.localPackName) {
      this.localPackName = cleaned;
      this.identifyWs();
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

  getActivePackName(): string {
    return this.localPackName || this.profile?.packName || 'Hollow Creek Pack';
  }

  async registerWithEmail(username: string, email: string, password: string, packName?: string): Promise<{ ok: boolean; error?: string }> {
    const cleanName = sanitizeString(username, 24);
    const cleanEmail = sanitizeString(email, 120);
    if (cleanName.length < 2) {
      return { ok: false, error: 'Username must be at least 2 characters.' };
    }
    if (!cleanEmail.includes('@')) {
      return { ok: false, error: 'Please provide a valid email address.' };
    }
    if (!password || password.length < 6) {
      return { ok: false, error: 'Password must be at least 6 characters.' };
    }
    if (packName) this.localPackName = sanitizeString(packName, 36, this.localPackName);
    this.pendingUsername = cleanName;
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
      await updateProfile(cred.user, { displayName: cleanName }).catch(() => undefined);
      await this.ensureUserProfile(cred.user, cleanName);
      this.identifyWs();
      this.emitUpdate();
      return { ok: true };
    } catch (err) {
      this.pendingUsername = null;
      return { ok: false, error: mapAuthError(err) };
    }
  }

  async loginWithEmail(email: string, password: string): Promise<{ ok: boolean; error?: string }> {
    const cleanEmail = sanitizeString(email, 120);
    if (!cleanEmail || !password) {
      return { ok: false, error: 'Enter both email and password.' };
    }
    try {
      await signInWithEmailAndPassword(auth, cleanEmail, password);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: mapAuthError(err) };
    }
  }

  async loginWithGoogle(): Promise<{ ok: boolean; error?: string }> {
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
      return { ok: true };
    } catch (err) {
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
    try {
      const existing = await getDoc(ref);
      if (existing.exists()) {
        await updateDoc(ref, {
          username: this.profile.username,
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

  identifyWs(): void {
    this.sendWs({
      type: 'auth:identify',
      uid: this.getActiveUid(),
      username: this.getActiveUsername(),
      packName: this.getActivePackName()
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
