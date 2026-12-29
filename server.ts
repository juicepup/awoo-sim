import express from 'express';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';
const FIREBASE_PROJECT_ID = 'galvanized-glow-8g33w';
const FIREBASE_CERT_URL = 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

const VALID_AVATAR_IDS = new Set([
  'wolf_silver',
  'wolf_ember',
  'wolf_frost',
  'wolf_moss',
  'wolf_eclipse',
  'wolf_royal',
  'wolf_mystic',
  'wolf_warden'
]);

type ClientPresence = {
  clientId: string;
  uid: string;
  verifiedUid: string | null;
  username: string;
  packName: string;
  avatarId: string;
  roomId: string | null;
};

type ChatMessage = {
  id: string;
  kind: 'chat' | 'trade' | 'pvp_invite' | 'system';
  uid: string;
  username: string;
  packName: string;
  avatarId: string;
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
};

type PvpWolfInput = {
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
};

type PvpWolfEntity = PvpWolfInput & {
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
};

type PvpPrey = {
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
};

type PvpCarcass = {
  id: string;
  name: string;
  x: number;
  y: number;
  meatLeft: number;
  ownerSide: 'host' | 'guest' | 'neutral';
};

type PvpRoom = {
  id: string;
  mode: 'forest_race' | 'totem_siege';
  status: 'waiting' | 'active' | 'ended';
  hostClientId: string;
  hostUid: string;
  hostUsername: string;
  hostPackName: string;
  guestClientId: string | null;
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
  interval?: ReturnType<typeof setInterval>;
};

const VALID_TRADE_RESOURCES = new Set([
  'berries', 'meat', 'jerky', 'herbs', 'sticks', 'stones', 'bones', 'sharpFlint', 'rareHerbs', 'pelts'
]);

const clients = new Map<WebSocket, ClientPresence>();
const chatHistory: ChatMessage[] = [];
const pvpRooms = new Map<string, PvpRoom>();
const lastChatAt = new Map<string, number>();
const lastAuthAt = new Map<string, number>();
const lastTerritoryActAt = new Map<string, number>();

let cachedFirebaseCerts: Record<string, string> = {};
let certsExpiresAtMs = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpiresAtMs && Object.keys(cachedFirebaseCerts).length > 0) {
    return cachedFirebaseCerts;
  }
  try {
    const resp = await fetch(FIREBASE_CERT_URL);
    if (!resp.ok) return cachedFirebaseCerts;
    const cc = resp.headers.get('cache-control') || '';
    const match = cc.match(/max-age=(\d+)/i);
    const maxAgeSec = match ? Math.max(60, Number(match[1])) : 3600;
    const json = (await resp.json()) as Record<string, string>;
    if (json && typeof json === 'object') {
      cachedFirebaseCerts = json;
      certsExpiresAtMs = now + maxAgeSec * 1000;
    }
  } catch {
    // Keep last cached certs if network fetch fails temporarily
  }
  return cachedFirebaseCerts;
}

function decodeBase64Url(input: string): Buffer {
  const padLen = (4 - (input.length % 4)) % 4;
  const b64 = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  return Buffer.from(b64, 'base64');
}

async function verifyFirebaseIdToken(token: string): Promise<{ uid: string } | null> {
  if (!token || typeof token !== 'string' || token.length > 8192) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(decodeBase64Url(parts[0]).toString('utf8')) as { alg?: string; kid?: string };
    if (header.alg !== 'RS256' || !header.kid) return null;
    const certs = await getFirebasePublicCerts();
    const pem = certs[header.kid];
    if (!pem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const signature = decodeBase64Url(parts[2]);
    if (!verifier.verify(pem, signature)) return null;

    const payload = JSON.parse(decodeBase64Url(parts[1]).toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      auth_time?: number;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== FIREBASE_PROJECT_ID) return null;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    if (typeof payload.sub !== 'string' || payload.sub.length < 1 || payload.sub.length > 128) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
    if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300) return null;
    return { uid: payload.sub };
  } catch {
    return null;
  }
}

let seqCounter = 1;
function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${(seqCounter++).toString(36)}`;
}

function cleanStr(val: unknown, maxLen: number, fallback = ''): string {
  if (typeof val !== 'string') return fallback;
  return val.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen) || fallback;
}

function sanitizeAvatarId(val: unknown): string {
  const s = typeof val === 'string' ? val.trim() : '';
  return VALID_AVATAR_IDS.has(s) ? s : 'wolf_silver';
}

function sanitizeHandle(val: unknown, fallback: string): string {
  const raw = cleanStr(val, 20, '');
  if (/^[a-zA-Z0-9_]{2,20}$/.test(raw)) return raw;
  return fallback;
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function addChatMessage(msg: ChatMessage): void {
  chatHistory.push(msg);
  if (chatHistory.length > 60) {
    chatHistory.splice(0, chatHistory.length - 60);
  }
  broadcastAll({ type: 'chat:message', message: msg });
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastAll(payload: unknown): void {
  const serialized = JSON.stringify(payload);
  for (const [sock] of clients) {
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(serialized);
    }
  }
}

function broadcastPresenceAndRooms(): void {
  const online: Array<{ clientId: string; uid: string; username: string; packName: string; avatarId: string; inPvp: boolean }> = [];
  for (const [, p] of clients) {
    online.push({
      clientId: p.clientId,
      uid: p.uid,
      username: p.username,
      packName: p.packName,
      avatarId: p.avatarId,
      inPvp: !!p.roomId
    });
  }
  const roomsSummary = Array.from(pvpRooms.values())
    .filter((r) => r.status !== 'ended')
    .map((r) => ({
      id: r.id,
      mode: r.mode,
      status: r.status,
      hostUsername: r.hostUsername,
      hostPackName: r.hostPackName,
      guestUsername: r.guestUsername,
      guestPackName: r.guestPackName,
      timeRemaining: Math.round(r.timeRemaining)
    }));
  broadcastAll({ type: 'lobby:sync', online, rooms: roomsSummary });
}

function sanitizeWolfInputs(rawWolves: unknown, side: 'host' | 'guest'): PvpWolfEntity[] {
  const list = Array.isArray(rawWolves) ? rawWolves.slice(0, 4) : [];
  const baseX = side === 'host' ? 115 : 985;
  const parsed: PvpWolfEntity[] = [];

  for (let i = 0; i < Math.max(1, list.length); i++) {
    const raw = (list[i] || {}) as Record<string, unknown>;
    const hasArmor = !!raw.hasArmor;
    const muts = Array.isArray(raw.mutations)
      ? raw.mutations.filter((m): m is string => typeof m === 'string').slice(0, 4)
      : [];
    const maxHp = 110 + (hasArmor ? 30 : 0) + (muts.includes('Chitin Armor') ? 25 : 0);
    const yOff = 230 + i * 75;
    parsed.push({
      id: Number(raw.id) || (side === 'host' ? 100 + i : 200 + i),
      name: cleanStr(raw.name, 22, side === 'host' ? `Pack Wolf ${i + 1}` : `Rival Wolf ${i + 1}`),
      coatPrimary: cleanStr(raw.coatPrimary, 16, '#5c6672'),
      coatSecondary: cleanStr(raw.coatSecondary, 16, '#a5b0ba'),
      eyeColor: cleanStr(raw.eyeColor, 16, '#e6b85c'),
      mutations: muts,
      hasSpear: !!raw.hasSpear,
      hasArmor,
      hasCloak: !!raw.hasCloak,
      bravery: clampNum(raw.bravery, 0, 100, 55),
      intellect: clampNum(raw.intellect, 0, 100, 55),
      side,
      x: baseX,
      y: yOff,
      vx: 0,
      vy: 0,
      hp: maxHp,
      maxHp,
      carryingMeat: 0,
      carryingHeart: false,
      carryingJerky: 0,
      action: 'idle',
      targetX: baseX,
      targetY: yOff,
      targetId: null,
      cooldown: 0,
      respawnTimer: 0
    });
  }
  return parsed;
}

function createInitialPrey(): PvpPrey[] {
  return [
    { id: makeId('prey'), kind: 'rabbit', name: 'Snow Hare', x: 370, y: 185, vx: 0, vy: 0, hp: 36, maxHp: 36, meat: 3, alive: true, respawnTimer: 0 },
    { id: makeId('prey'), kind: 'rabbit', name: 'Forest Rabbit', x: 730, y: 515, vx: 0, vy: 0, hp: 36, maxHp: 36, meat: 3, alive: true, respawnTimer: 0 },
    { id: makeId('prey'), kind: 'deer', name: 'Timber Stag', x: 480, y: 215, vx: 0, vy: 0, hp: 85, maxHp: 85, meat: 7, alive: true, respawnTimer: 0 },
    { id: makeId('prey'), kind: 'deer', name: 'Pine Doe', x: 630, y: 485, vx: 0, vy: 0, hp: 85, maxHp: 85, meat: 7, alive: true, respawnTimer: 0 },
    { id: makeId('prey'), kind: 'boar', name: 'Tusked Boar', x: 545, y: 550, vx: 0, vy: 0, hp: 120, maxHp: 120, meat: 10, alive: true, respawnTimer: 0 },
    { id: makeId('prey'), kind: 'dire_bear', name: 'Mutated Dire Bear', x: 550, y: 350, vx: 0, vy: 0, hp: 340, maxHp: 340, meat: 24, alive: true, respawnTimer: 0 }
  ];
}

function sendRoomState(room: PvpRoom): void {
  const payload = {
    type: 'pvp:state',
    room: {
      id: room.id,
      mode: room.mode,
      status: room.status,
      hostUid: room.hostUid,
      hostUsername: room.hostUsername,
      hostPackName: room.hostPackName,
      guestUid: room.guestUid,
      guestUsername: room.guestUsername,
      guestPackName: room.guestPackName,
      timeRemaining: Math.max(0, Math.round(room.timeRemaining)),
      hostScore: room.hostScore,
      guestScore: room.guestScore,
      hostTowerHp: Math.round(room.hostTowerHp),
      guestTowerHp: Math.round(room.guestTowerHp),
      heartSpawned: room.heartSpawned,
      heartHolderWolfId: room.heartHolderWolfId,
      heartPos: room.heartPos,
      wolves: room.wolves,
      prey: room.prey,
      carcasses: room.carcasses,
      feed: room.feed.slice(0, 8),
      winnerSide: room.winnerSide,
      winReason: room.winReason
    }
  };
  const serialized = JSON.stringify(payload);
  for (const [sock, p] of clients) {
    if (sock.readyState === WebSocket.OPEN && p.roomId === room.id) {
      sock.send(serialized);
    }
  }
}

function finishPvpRoom(room: PvpRoom, winnerSide: 'host' | 'guest' | 'draw', reason: string): void {
  if (room.status === 'ended') return;
  room.status = 'ended';
  room.winnerSide = winnerSide;
  room.winReason = reason;
  if (room.interval) {
    clearInterval(room.interval);
    room.interval = undefined;
  }
  room.feed.unshift(reason);
  sendRoomState(room);

  const winnerName = winnerSide === 'host'
    ? room.hostPackName
    : winnerSide === 'guest'
      ? (room.guestPackName || 'Challenger')
      : 'Draw';
  addChatMessage({
    id: makeId('sys'),
    kind: 'system',
    uid: 'system',
    username: 'Arena',
    packName: 'AWOO Arena',
    avatarId: 'wolf_royal',
    text: winnerSide === 'draw'
      ? `Match ended in a draw (${room.hostPackName} vs ${room.guestPackName}): ${reason}`
      : `${winnerName} won the ${room.mode === 'forest_race' ? 'Outer Forest Race' : 'Totem Siege'}! (${reason})`,
    timestamp: Date.now()
  });

  setTimeout(() => {
    for (const [, p] of clients) {
      if (p.roomId === room.id) p.roomId = null;
    }
    pvpRooms.delete(room.id);
    broadcastPresenceAndRooms();
  }, 6000);
}

function stepPvpRoom(room: PvpRoom, dt: number): void {
  if (room.status !== 'active') return;
  room.timeRemaining = Math.max(0, room.timeRemaining - dt);

  const campPos = (side: 'host' | 'guest') => (side === 'host' ? { x: 95, y: 350 } : { x: 1005, y: 350 });
  const enemyCampPos = (side: 'host' | 'guest') => (side === 'host' ? { x: 1005, y: 350 } : { x: 95, y: 350 });

  // Update prey movement & respawn in Outer Forest Race
  if (room.mode === 'forest_race') {
    for (const pr of room.prey) {
      if (!pr.alive) {
        if (pr.kind !== 'dire_bear') {
          pr.respawnTimer -= dt;
          if (pr.respawnTimer <= 0) {
            pr.alive = true;
            pr.hp = pr.maxHp;
            pr.x = 260 + Math.random() * 580;
            pr.y = 100 + Math.random() * 500;
          }
        }
        continue;
      }
      if (Math.random() < 0.04) {
        const ang = Math.random() * Math.PI * 2;
        const spd = pr.kind === 'rabbit' ? 48 : pr.kind === 'deer' ? 40 : pr.kind === 'boar' ? 28 : 16;
        pr.vx = Math.cos(ang) * spd;
        pr.vy = Math.sin(ang) * spd;
      }
      pr.x = Math.max(210, Math.min(890, pr.x + pr.vx * dt));
      pr.y = Math.max(70, Math.min(630, pr.y + pr.vy * dt));
    }
  }

  // Update each wolf
  for (const w of room.wolves) {
    if (w.cooldown > 0) w.cooldown = Math.max(0, w.cooldown - dt);
    if (w.respawnTimer > 0) {
      w.respawnTimer = Math.max(0, w.respawnTimer - dt);
      if (w.respawnTimer <= 0) {
        const c = campPos(w.side);
        w.x = c.x;
        w.y = c.y + (Math.random() - 0.5) * 90;
        w.hp = w.maxHp;
        w.action = 'idle';
      }
      continue;
    }

    const speed = (96 + (w.mutations.includes('Twin Tails') ? 26 : 0)) * (w.carryingMeat > 0 || w.carryingHeart ? 0.85 : 1);
    const dmgBase = 14 + (w.hasSpear ? 9 : 0) + (w.mutations.includes('Venom Fang') ? 7 : 0) + (w.mutations.includes('Redfang Berserker Fangs') ? 7 : 0);

    // Choose automatic follow-up destination if hauling or acting
    if ((w.carryingMeat > 0 || w.carryingHeart || w.carryingJerky > 0) && w.action !== 'move') {
      w.action = 'haul';
    }

    if (w.action === 'haul') {
      const home = campPos(w.side);
      w.targetX = home.x;
      w.targetY = home.y;
    } else if (w.action === 'hunt' && room.mode === 'forest_race') {
      let targetPrey = room.prey.find((p) => p.id === w.targetId && p.alive);
      if (!targetPrey) {
        targetPrey = room.prey
          .filter((p) => p.alive)
          .sort((a, b) => Math.hypot(a.x - w.x, a.y - w.y) - Math.hypot(b.x - w.x, b.y - w.y))[0];
      }
      if (targetPrey) {
        w.targetId = targetPrey.id;
        w.targetX = targetPrey.x;
        w.targetY = targetPrey.y;
        if (Math.hypot(targetPrey.x - w.x, targetPrey.y - w.y) <= 28 && w.cooldown <= 0) {
          w.cooldown = 0.8;
          targetPrey.hp -= dmgBase;
          if (targetPrey.kind === 'boar' || targetPrey.kind === 'dire_bear') {
            const retal = targetPrey.kind === 'dire_bear' ? 16 : 9;
            w.hp = Math.max(0, w.hp - (w.hasArmor ? retal * 0.72 : retal));
          }
          if (targetPrey.hp <= 0) {
            targetPrey.alive = false;
            targetPrey.respawnTimer = 14;
            if (targetPrey.kind === 'dire_bear') {
              const winName = w.side === 'host' ? room.hostPackName : (room.guestPackName || 'Challenger');
              finishPvpRoom(room, w.side, `${winName} slew the Mutated Dire Bear!`);
              return;
            }
            const carry = Math.min(targetPrey.meat, 6);
            w.carryingMeat += carry;
            const rem = targetPrey.meat - carry;
            if (rem > 0) {
              room.carcasses.push({
                id: makeId('carc'),
                name: targetPrey.name,
                x: targetPrey.x,
                y: targetPrey.y,
                meatLeft: rem,
                ownerSide: w.side
              });
            }
            w.action = 'haul';
            room.feed.unshift(`${w.name} felled ${targetPrey.name} (+${carry} Meat hauled).`);
          }
        }
      }
    } else if (w.action === 'steal') {
      // Ambush rival wolves carrying loot OR grab unguarded carcass!
      const rivalCarriers = room.wolves.filter(
        (rw) => rw.side !== w.side && rw.respawnTimer <= 0 && (rw.carryingMeat > 0 || rw.carryingHeart || rw.carryingJerky > 0)
      );
      const rivalWolf = rivalCarriers[0] || room.wolves.find((rw) => rw.side !== w.side && rw.respawnTimer <= 0);
      const freeCarcass = room.carcasses.find((c) => c.meatLeft > 0);
      if (freeCarcass && (!rivalCarriers.length || Math.hypot(freeCarcass.x - w.x, freeCarcass.y - w.y) < 120)) {
        w.targetX = freeCarcass.x;
        w.targetY = freeCarcass.y;
        if (Math.hypot(freeCarcass.x - w.x, freeCarcass.y - w.y) <= 24) {
          const take = Math.min(freeCarcass.meatLeft, 5);
          freeCarcass.meatLeft -= take;
          w.carryingMeat += take;
          w.action = 'haul';
          room.feed.unshift(`${w.name} snatched ${take} Meat from an unguarded carcass!`);
        }
      } else if (rivalWolf) {
        w.targetX = rivalWolf.x;
        w.targetY = rivalWolf.y;
        if (Math.hypot(rivalWolf.x - w.x, rivalWolf.y - w.y) <= 28 && w.cooldown <= 0) {
          w.cooldown = 0.75;
          const armorMult = rivalWolf.hasArmor ? 0.72 : 1;
          rivalWolf.hp = Math.max(0, rivalWolf.hp - dmgBase * armorMult);
          if (rivalWolf.hp <= 0) {
            if (rivalWolf.carryingMeat > 0) {
              w.carryingMeat += rivalWolf.carryingMeat;
              rivalWolf.carryingMeat = 0;
            }
            if (rivalWolf.carryingJerky > 0) {
              w.carryingJerky += rivalWolf.carryingJerky;
              rivalWolf.carryingJerky = 0;
            }
            if (rivalWolf.carryingHeart) {
              rivalWolf.carryingHeart = false;
              w.carryingHeart = true;
              room.heartHolderWolfId = `${w.side}:${w.id}`;
            }
            rivalWolf.respawnTimer = 8;
            w.action = (w.carryingMeat > 0 || w.carryingHeart || w.carryingJerky > 0) ? 'haul' : 'idle';
            room.feed.unshift(`${w.name} ambushed ${rivalWolf.name}!`);
          }
        }
      }
    } else if (w.action === 'capture' && room.mode === 'totem_siege') {
      if (room.heartSpawned && !room.heartHolderWolfId) {
        w.targetX = room.heartPos.x;
        w.targetY = room.heartPos.y;
        if (Math.hypot(room.heartPos.x - w.x, room.heartPos.y - w.y) <= 24) {
          w.carryingHeart = true;
          room.heartHolderWolfId = `${w.side}:${w.id}`;
          w.action = 'haul';
          room.feed.unshift(`${w.name} seized the Mutagenic Heart!`);
        }
      } else {
        w.action = 'attack_tower';
      }
    } else if (w.action === 'attack_tower' && room.mode === 'totem_siege') {
      const eCamp = enemyCampPos(w.side);
      w.targetX = eCamp.x;
      w.targetY = eCamp.y;
      if (Math.hypot(eCamp.x - w.x, eCamp.y - w.y) <= 38 && w.cooldown <= 0) {
        w.cooldown = 0.85;
        if (w.side === 'host') room.guestTowerHp = Math.max(0, room.guestTowerHp - dmgBase);
        else room.hostTowerHp = Math.max(0, room.hostTowerHp - dmgBase);

        if (w.carryingJerky === 0 && Math.random() < 0.4) {
          w.carryingJerky = 2;
          w.action = 'haul';
          room.feed.unshift(`${w.name} raided enemy camp and stole 2 Smoked Jerky!`);
        }
        if (room.guestTowerHp <= 0) {
          finishPvpRoom(room, 'host', `${room.hostPackName} shattered ${room.guestPackName}'s Watchtower!`);
          return;
        }
        if (room.hostTowerHp <= 0) {
          finishPvpRoom(room, 'guest', `${room.guestPackName} shattered ${room.hostPackName}'s Watchtower!`);
          return;
        }
      }
    } else if (w.action === 'defend') {
      const home = campPos(w.side);
      const intruder = room.wolves
        .filter((rw) => rw.side !== w.side && rw.respawnTimer <= 0)
        .sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y))[0];
      if (intruder && Math.hypot(intruder.x - home.x, intruder.y - home.y) < 380) {
        w.targetX = intruder.x;
        w.targetY = intruder.y;
        if (Math.hypot(intruder.x - w.x, intruder.y - w.y) <= 28 && w.cooldown <= 0) {
          w.cooldown = 0.75;
          intruder.hp = Math.max(0, intruder.hp - dmgBase * 1.15);
          if (intruder.hp <= 0) {
            if (intruder.carryingHeart) {
              intruder.carryingHeart = false;
              room.heartHolderWolfId = null;
              room.heartPos = { x: 550, y: 350 };
            }
            intruder.carryingMeat = 0;
            intruder.carryingJerky = 0;
            intruder.respawnTimer = 8;
            room.feed.unshift(`${w.name} repelled ${intruder.name} from camp!`);
          }
        }
      } else {
        w.targetX = home.x + (w.side === 'host' ? 55 : -55);
        w.targetY = home.y;
      }
    }

    // Move wolf toward target
    const dx = w.targetX - w.x;
    const dy = w.targetY - w.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 4) {
      const step = Math.min(dist, speed * dt);
      w.vx = (dx / dist) * speed;
      w.vy = (dy / dist) * speed;
      w.x += (dx / dist) * step;
      w.y += (dy / dist) * step;
    } else {
      w.vx = 0;
      w.vy = 0;
      if (w.action === 'move') w.action = 'idle';
    }

    // Check camp delivery
    const home = campPos(w.side);
    if (Math.hypot(home.x - w.x, home.y - w.y) <= 36) {
      if (w.carryingMeat > 0) {
        if (w.side === 'host') room.hostScore += w.carryingMeat;
        else room.guestScore += w.carryingMeat;
        w.carryingMeat = 0;
        w.action = room.mode === 'forest_race' ? 'hunt' : 'idle';
      }
      if (w.carryingJerky > 0) {
        if (w.side === 'host') room.hostScore += w.carryingJerky;
        else room.guestScore += w.carryingJerky;
        w.carryingJerky = 0;
        w.action = 'defend';
      }
      if (w.carryingHeart) {
        w.carryingHeart = false;
        room.heartHolderWolfId = null;
        room.heartPos = { x: 550, y: 350 };
        if (w.side === 'host') room.hostScore += 5;
        else room.guestScore += 5;
        room.feed.unshift(`${w.name} captured a Mutagenic Heart (+5 pts)!`);
      }

      if (room.mode === 'forest_race') {
        if (room.hostScore >= 30) {
          finishPvpRoom(room, 'host', `${room.hostPackName} hauled 30 Meat to camp!`);
          return;
        }
        if (room.guestScore >= 30) {
          finishPvpRoom(room, 'guest', `${room.guestPackName} hauled 30 Meat to camp!`);
          return;
        }
      } else if (room.mode === 'totem_siege') {
        if (room.hostScore >= 10) {
          finishPvpRoom(room, 'host', `${room.hostPackName} reached 10 Siege Points!`);
          return;
        }
        if (room.guestScore >= 10) {
          finishPvpRoom(room, 'guest', `${room.guestPackName} reached 10 Siege Points!`);
          return;
        }
      }
    }

    if (w.hp <= 0 && w.respawnTimer <= 0) {
      if (w.carryingHeart) {
        w.carryingHeart = false;
        room.heartHolderWolfId = null;
        room.heartPos = { x: 550, y: 350 };
      }
      w.carryingMeat = 0;
      w.carryingJerky = 0;
      w.respawnTimer = 8;
    }
  }

  room.carcasses = room.carcasses.filter((c) => c.meatLeft > 0);

  if (room.timeRemaining <= 0) {
    if (room.hostScore > room.guestScore) {
      finishPvpRoom(room, 'host', `Time expired (${room.hostScore} vs ${room.guestScore}).`);
    } else if (room.guestScore > room.hostScore) {
      finishPvpRoom(room, 'guest', `Time expired (${room.guestScore} vs ${room.hostScore}).`);
    } else {
      finishPvpRoom(room, 'draw', `Tied score (${room.hostScore} - ${room.guestScore}) at 0s.`);
    }
    return;
  }

  sendRoomState(room);
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, onlinePlayers: clients.size, activeRooms: pvpRooms.size });
  });

  const aistudioAssetsDir = path.resolve(__dirname, isProd ? 'dist/assets/aistudio' : 'public/assets/aistudio');
  app.use('/assets/aistudio', express.static(aistudioAssetsDir, {
    acceptRanges: true,
    maxAge: '1h',
    setHeaders: (res, filePath) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Accept-Ranges', 'bytes');
      if (filePath.endsWith('.mp3')) {
        res.setHeader('Content-Type', 'audio/mpeg');
      }
    }
  }));

  if (isProd) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const clientId = makeId('cli');
    const presence: ClientPresence = {
      clientId,
      uid: clientId,
      verifiedUid: null,
      username: `Guest_${clientId.slice(-4)}`,
      packName: 'AWOO Pack',
      avatarId: 'wolf_silver',
      roomId: null
    };
    clients.set(ws, presence);

    sendJson(ws, { type: 'chat:history', messages: chatHistory });
    broadcastPresenceAndRooms();

    ws.on('message', async (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString('utf8')) as Record<string, unknown>;
      } catch {
        return;
      }
      const type = cleanStr(msg.type, 40);
      const p = clients.get(ws);
      if (!p) return;

      if (type === 'auth:identify') {
        const now = Date.now();
        const prevAuth = lastAuthAt.get(p.clientId) || 0;
        if (prevAuth > 0 && now - prevAuth < 450) return;
        lastAuthAt.set(p.clientId, now);

        p.avatarId = sanitizeAvatarId(msg.avatarId);
        p.packName = cleanStr(msg.packName, 36, p.packName);

        const rawToken = typeof msg.idToken === 'string' ? msg.idToken.trim() : '';
        if (rawToken) {
          const verified = await verifyFirebaseIdToken(rawToken);
          if (!clients.has(ws)) return;
          if (verified) {
            p.verifiedUid = verified.uid;
            p.uid = verified.uid;
            p.username = sanitizeHandle(msg.username, `Wolf_${verified.uid.slice(0, 5)}`);
            broadcastPresenceAndRooms();
            return;
          }
        }

        // Unauthenticated / guest connections cannot claim registered UIDs or non-guest handles
        p.verifiedUid = null;
        const guestHint = cleanStr(msg.uid, 40, '');
        p.uid = /^guest_[a-zA-Z0-9_-]{4,32}$/.test(guestHint) ? guestHint : p.clientId;
        p.username = `Guest_${p.uid.slice(-4)}`;
        broadcastPresenceAndRooms();
        return;
      }

      if (type === 'chat:send') {
        const now = Date.now();
        if (now - (lastChatAt.get(p.clientId) || 0) < 450) return;
        lastChatAt.set(p.clientId, now);
        const text = cleanStr(msg.text, 240);
        if (!text) return;
        addChatMessage({
          id: makeId('msg'),
          kind: 'chat',
          uid: p.uid,
          username: p.username,
          packName: p.packName,
          avatarId: p.avatarId,
          text,
          timestamp: now
        });
        return;
      }

      if (type === 'trade:create') {
        const giveRes = cleanStr(msg.giveRes, 24);
        const wantRes = cleanStr(msg.wantRes, 24);
        const giveAmt = Math.round(clampNum(msg.giveAmt, 1, 25, 1));
        const wantAmt = Math.round(clampNum(msg.wantAmt, 1, 25, 1));
        if (!VALID_TRADE_RESOURCES.has(giveRes) || !VALID_TRADE_RESOURCES.has(wantRes) || giveRes === wantRes) return;
        const tradeId = makeId('trd');
        addChatMessage({
          id: makeId('msg'),
          kind: 'trade',
          uid: p.uid,
          username: p.username,
          packName: p.packName,
          avatarId: p.avatarId,
          text: `Trade Offer: ${giveAmt} ${giveRes} for ${wantAmt} ${wantRes}`,
          timestamp: Date.now(),
          trade: {
            id: tradeId,
            giveRes,
            giveAmt,
            wantRes,
            wantAmt,
            status: 'open'
          }
        });
        return;
      }

      if (type === 'trade:accept') {
        const tradeId = cleanStr(msg.tradeId, 64);
        const chatMsg = chatHistory.find((m) => m.trade && m.trade.id === tradeId);
        if (!chatMsg || !chatMsg.trade || chatMsg.trade.status !== 'open') return;
        if (chatMsg.uid === p.uid) return;
        chatMsg.trade.status = 'accepted';
        chatMsg.trade.acceptedByUsername = p.username;
        broadcastAll({ type: 'trade:updated', messageId: chatMsg.id, trade: chatMsg.trade });

        // Notify both offerer and accepter to apply the verified swap
        for (const [sock, cp] of clients) {
          if (sock.readyState !== WebSocket.OPEN) continue;
          if (cp.uid === chatMsg.uid) {
            sendJson(sock, {
              type: 'trade:execute',
              role: 'offerer',
              partner: p.username,
              giveRes: chatMsg.trade.giveRes,
              giveAmt: chatMsg.trade.giveAmt,
              wantRes: chatMsg.trade.wantRes,
              wantAmt: chatMsg.trade.wantAmt
            });
          } else if (cp.clientId === p.clientId) {
            sendJson(sock, {
              type: 'trade:execute',
              role: 'accepter',
              partner: chatMsg.username,
              giveRes: chatMsg.trade.giveRes,
              giveAmt: chatMsg.trade.giveAmt,
              wantRes: chatMsg.trade.wantRes,
              wantAmt: chatMsg.trade.wantAmt
            });
          }
        }
        return;
      }

      if (type === 'pvp:create') {
        if (p.roomId) return;
        const mode = msg.mode === 'totem_siege' ? 'totem_siege' : 'forest_race';
        const roomId = makeId('room');
        const room: PvpRoom = {
          id: roomId,
          mode,
          status: 'waiting',
          hostClientId: p.clientId,
          hostUid: p.uid,
          hostUsername: p.username,
          hostPackName: cleanStr(msg.packName, 36, p.packName),
          guestClientId: null,
          guestUid: null,
          guestUsername: null,
          guestPackName: null,
          timeRemaining: 180,
          hostScore: 0,
          guestScore: 0,
          hostTowerHp: 250,
          guestTowerHp: 250,
          heartSpawned: mode === 'totem_siege',
          heartHolderWolfId: null,
          heartPos: { x: 550, y: 350 },
          wolves: sanitizeWolfInputs(msg.wolves, 'host'),
          prey: mode === 'forest_race' ? createInitialPrey() : [],
          carcasses: [],
          feed: [`${p.username} opened a ${mode === 'forest_race' ? 'Outer Forest Race' : 'Border Totem Siege'} room.`],
          winnerSide: null,
          winReason: ''
        };
        pvpRooms.set(roomId, room);
        p.roomId = roomId;
        sendRoomState(room);
        broadcastPresenceAndRooms();
        return;
      }

      if (type === 'pvp:share') {
        const room = p.roomId ? pvpRooms.get(p.roomId) : null;
        if (!room || room.status !== 'waiting') return;
        const title = room.mode === 'forest_race' ? 'Outer Forest Race (3m)' : 'Border Totem Siege (3m)';
        addChatMessage({
          id: makeId('msg'),
          kind: 'pvp_invite',
          uid: p.uid,
          username: p.username,
          packName: p.packName,
          avatarId: p.avatarId,
          text: `Challenging all packs to ${title}!`,
          timestamp: Date.now(),
          roomInvite: { roomId: room.id, mode: room.mode, title }
        });
        return;
      }

      if (type === 'pvp:join') {
        if (p.roomId) return;
        const roomId = cleanStr(msg.roomId, 64);
        const room = pvpRooms.get(roomId);
        if (!room || room.status !== 'waiting' || room.hostClientId === p.clientId) return;
        room.guestClientId = p.clientId;
        room.guestUid = p.uid;
        room.guestUsername = p.username;
        room.guestPackName = cleanStr(msg.packName, 36, p.packName);
        room.wolves.push(...sanitizeWolfInputs(msg.wolves, 'guest'));
        room.status = 'active';
        room.feed.unshift(`${room.guestPackName} (${p.username}) joined! Battle started!`);
        p.roomId = roomId;
        room.interval = setInterval(() => stepPvpRoom(room, 0.1), 100);
        sendRoomState(room);
        broadcastPresenceAndRooms();
        return;
      }

      if (type === 'pvp:order') {
        const room = p.roomId ? pvpRooms.get(p.roomId) : null;
        if (!room || room.status !== 'active') return;
        const side: 'host' | 'guest' | null =
          room.hostClientId === p.clientId ? 'host' : room.guestClientId === p.clientId ? 'guest' : null;
        if (!side) return;

        const wolfId = Number(msg.wolfId);
        const wolf = room.wolves.find((w) => w.side === side && w.id === wolfId && w.respawnTimer <= 0);
        if (!wolf) return;

        const action = cleanStr(msg.action, 20);
        const validActions = new Set(['move', 'hunt', 'haul', 'steal', 'capture', 'attack_tower', 'defend']);
        if (!validActions.has(action)) return;
        wolf.action = action as PvpWolfEntity['action'];
        if (action === 'move') {
          wolf.targetX = clampNum(msg.x, 40, 1060, wolf.x);
          wolf.targetY = clampNum(msg.y, 40, 660, wolf.y);
        }
        sendRoomState(room);
        return;
      }

      if (type === 'pvp:leave') {
        const room = p.roomId ? pvpRooms.get(p.roomId) : null;
        p.roomId = null;
        if (!room) {
          broadcastPresenceAndRooms();
          return;
        }
        if (room.status === 'waiting') {
          if (room.interval) clearInterval(room.interval);
          pvpRooms.delete(room.id);
        } else if (room.status === 'active') {
          const forfeiterSide = room.hostClientId === p.clientId ? 'host' : 'guest';
          const winnerSide = forfeiterSide === 'host' ? 'guest' : 'host';
          finishPvpRoom(room, winnerSide, `${p.username} withdrew from the arena.`);
        }
        broadcastPresenceAndRooms();
        return;
      }

      if (type === 'territory:placed') {
        broadcastAll({
          type: 'territory:refresh',
          sectorId: cleanStr(msg.sectorId, 20),
          actorUid: p.uid
        });
        return;
      }

      if (type === 'territory:interact') {
        const now = Date.now();
        if (now - (lastTerritoryActAt.get(p.clientId) || 0) < 2500) return;
        lastTerritoryActAt.set(p.clientId, now);
        const validKinds = new Set([
          'visit',
          'raid',
          'alliance_request',
          'alliance_accept',
          'alliance_gift',
          'skirmish'
        ]);
        const validOutcomes = new Set([
          'friendly',
          'victory',
          'repelled',
          'proposed',
          'allied',
          'gift_sent',
          'skirmish_win',
          'skirmish_repelled'
        ]);
        const rawKind = cleanStr(msg.kind, 24, 'visit');
        const kind = validKinds.has(rawKind) ? rawKind : 'visit';
        const rawOutcome = cleanStr(msg.outcome, 24, 'friendly');
        const outcome = validOutcomes.has(rawOutcome) ? rawOutcome : 'friendly';
        const targetUid = cleanStr(msg.targetUid, 128);
        if (!targetUid || targetUid === p.uid) return;
        const giftRes = cleanStr(msg.giftRes, 24, '');
        const giftAmount = Math.round(clampNum(msg.giftAmount, 0, 50, 0));
        const payload = {
          type: 'territory:incoming',
          kind,
          event: {
            id: cleanStr(msg.eventId, 128),
            kind,
            sectorId: cleanStr(msg.sectorId, 20),
            actorUid: p.uid,
            actorUsername: p.username,
            actorPackName: p.packName,
            actorPower: Math.round(clampNum(msg.actorPower, 10, 5000, 100)),
            targetUid,
            outcome,
            spoilsNote: cleanStr(msg.spoilsNote, 140, ''),
            deltaIntegrity: Math.round(clampNum(msg.deltaIntegrity, -20, 20, 0)),
            ...(giftRes ? { giftRes } : {}),
            ...(giftAmount > 0 ? { giftAmount } : {}),
            coatPrimary: cleanStr(msg.coatPrimary, 20, '#6e7681'),
            coatSecondary: cleanStr(msg.coatSecondary, 20, '#b5bdc4'),
            eyeColor: cleanStr(msg.eyeColor, 20, '#e6b85c'),
            mutation: cleanStr(msg.mutation, 48, ''),
            envoyName: cleanStr(msg.envoyName, 28, 'Envoy'),
            createdAtMs: now
          }
        };
        for (const [sock, cp] of clients) {
          if (sock.readyState === WebSocket.OPEN && cp.uid === targetUid) {
            sendJson(sock, payload);
          }
        }
        broadcastAll({ type: 'territory:refresh', sectorId: payload.event.sectorId, actorUid: p.uid });
      }
    });

    ws.on('close', () => {
      const p = clients.get(ws);
      if (p?.roomId) {
        const room = pvpRooms.get(p.roomId);
        if (room) {
          if (room.status === 'waiting') {
            if (room.interval) clearInterval(room.interval);
            pvpRooms.delete(room.id);
          } else if (room.status === 'active') {
            const forfeiterSide = room.hostClientId === p.clientId ? 'host' : 'guest';
            const winnerSide = forfeiterSide === 'host' ? 'guest' : 'host';
            finishPvpRoom(room, winnerSide, `${p.username} disconnected.`);
          }
        }
      }
      clients.delete(ws);
      lastChatAt.delete(clientId);
      lastAuthAt.delete(clientId);
      lastTerritoryActAt.delete(clientId);
      broadcastPresenceAndRooms();
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`AWOO server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AWOO server:', err);
  process.exit(1);
});
