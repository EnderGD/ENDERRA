import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AccountState,
  ByokKeySummary,
  CreditBucket,
  LedgerEntry,
  LedgerEntryType,
  ModelMode,
  WorkspaceId,
} from '../src/shared/types';
import { BYOK_PROVIDERS } from '../src/shared/modelRegistry';

const STORE_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.join(STORE_DIR, 'enderra-ledger.json');
const DAY_MS = 24 * 60 * 60 * 1000;
const FREE_DAILY_ALLOWANCE = 40;

interface StoredAccount {
  sessionId: string;
  plan: 'free' | 'creator_daily' | 'studio_daily';
  freeDailyCredits: number;
  freeDailyAllowance: number;
  premiumDailyCredits: number;
  premiumDailyAllowance: number;
  bonusCredits: number;
  lastDailyResetAt: string;
  ledger: LedgerEntry[];
}

interface EncryptedSecret {
  iv: string;
  authTag: string;
  ciphertext: string;
  last4: string;
  updatedAt: string;
}

interface PersistedDb {
  accounts: Record<string, StoredAccount>;
}

// Ephemeral AES-256-GCM key derived from VAULT_ENCRYPTION_KEY or random 32 bytes.
// BYOK secrets are kept in server memory only and never written to disk in plaintext.
const rawVaultSeed = process.env.VAULT_ENCRYPTION_KEY?.trim();
const VAULT_KEY = rawVaultSeed
  ? crypto.createHash('sha256').update(rawVaultSeed).digest()
  : crypto.randomBytes(32);

const memoryVault = new Map<string, Map<string, EncryptedSecret>>();

let dbCache: PersistedDb | null = null;

function ensureDbLoaded(): PersistedDb {
  if (dbCache) return dbCache;
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as PersistedDb;
      if (parsed && typeof parsed.accounts === 'object') {
        dbCache = parsed;
        return dbCache;
      }
    }
  } catch {
    // Recover cleanly with empty store if corrupted
  }
  dbCache = { accounts: {} };
  return dbCache;
}

function saveDb(db: PersistedDb): void {
  try {
    if (!fs.existsSync(STORE_DIR)) {
      fs.mkdirSync(STORE_DIR, { recursive: true });
    }
    const tmpPath = `${STORE_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
    fs.renameSync(tmpPath, STORE_FILE);
  } catch {
    // Ignore disk write errors in read-only environments; memory cache stays authoritative
  }
}

export function createLedgerEntry(
  type: LedgerEntryType,
  amount: number,
  bucket: CreditBucket,
  description: string,
  mode: ModelMode,
  modelId?: string,
  workspace?: WorkspaceId
): LedgerEntry {
  return {
    id: `tx_${crypto.randomBytes(6).toString('hex')}`,
    timestamp: new Date().toISOString(),
    type,
    amount,
    bucket,
    modelId,
    workspace,
    description,
    mode,
  };
}

function getOrCreateStoredAccount(sessionId: string): StoredAccount {
  const db = ensureDbLoaded();
  let acct = db.accounts[sessionId];
  if (!acct) {
    const now = new Date().toISOString();
    acct = {
      sessionId,
      plan: 'free',
      freeDailyCredits: FREE_DAILY_ALLOWANCE,
      freeDailyAllowance: FREE_DAILY_ALLOWANCE,
      premiumDailyCredits: 0,
      premiumDailyAllowance: 0,
      bonusCredits: 25,
      lastDailyResetAt: now,
      ledger: [
        createLedgerEntry(
          'daily_claim',
          FREE_DAILY_ALLOWANCE,
          'free_daily',
          'Initial daily free studio allowance',
          'live'
        ),
        createLedgerEntry(
          'bonus_grant',
          25,
          'bonus',
          'Founder prototype starter bonus credits',
          'live'
        ),
      ],
    };
    db.accounts[sessionId] = acct;
    saveDb(db);
  }
  return acct;
}

export function getPublicAccountState(sessionId: string): AccountState {
  const acct = getOrCreateStoredAccount(sessionId);
  const lastResetMs = Date.parse(acct.lastDailyResetAt) || Date.now();
  const nextResetMs = lastResetMs + DAY_MS;
  const canClaimDaily = Date.now() >= nextResetMs;

  return {
    sessionId: acct.sessionId,
    plan: acct.plan,
    freeDailyCredits: acct.freeDailyCredits,
    freeDailyAllowance: acct.freeDailyAllowance,
    premiumDailyCredits: acct.premiumDailyCredits,
    premiumDailyAllowance: acct.premiumDailyAllowance,
    bonusCredits: acct.bonusCredits,
    lastDailyResetAt: acct.lastDailyResetAt,
    nextDailyResetAt: new Date(nextResetMs).toISOString(),
    canClaimDaily,
    ledger: acct.ledger.slice(0, 60),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
  };
}

export function getTotalAvailableCredits(sessionId: string): number {
  const acct = getOrCreateStoredAccount(sessionId);
  return acct.freeDailyCredits + acct.premiumDailyCredits + acct.bonusCredits;
}

export function consumeCredits(
  sessionId: string,
  cost: number,
  description: string,
  mode: ModelMode,
  modelId?: string,
  workspace?: WorkspaceId
): { ok: true; bucket: CreditBucket; ledgerEntry: LedgerEntry } | { ok: false; error: string } {
  const safeCost = Math.max(0, Math.floor(cost));
  const db = ensureDbLoaded();
  const acct = getOrCreateStoredAccount(sessionId);
  const total = acct.freeDailyCredits + acct.premiumDailyCredits + acct.bonusCredits;

  if (total < safeCost) {
    return {
      ok: false,
      error: `Insufficient credits (${total} available, ${safeCost} required). Claim daily refill or preview Pro plans in Credits & Pro.`,
    };
  }

  let remaining = safeCost;
  let primaryBucket: CreditBucket = 'free_daily';

  if (acct.freeDailyCredits > 0 && remaining > 0) {
    const take = Math.min(acct.freeDailyCredits, remaining);
    acct.freeDailyCredits -= take;
    remaining -= take;
    primaryBucket = 'free_daily';
  }
  if (acct.premiumDailyCredits > 0 && remaining > 0) {
    const take = Math.min(acct.premiumDailyCredits, remaining);
    acct.premiumDailyCredits -= take;
    remaining -= take;
    if (primaryBucket === 'free_daily' && take === safeCost) primaryBucket = 'premium_daily';
  }
  if (acct.bonusCredits > 0 && remaining > 0) {
    const take = Math.min(acct.bonusCredits, remaining);
    acct.bonusCredits -= take;
    remaining -= take;
    if (take === safeCost) primaryBucket = 'bonus';
  }

  const entry = createLedgerEntry(
    'deduction',
    -safeCost,
    primaryBucket,
    description,
    mode,
    modelId,
    workspace
  );
  acct.ledger.unshift(entry);
  acct.ledger = acct.ledger.slice(0, 120);
  saveDb(db);
  return { ok: true, bucket: primaryBucket, ledgerEntry: entry };
}

export function refundCredits(
  sessionId: string,
  amount: number,
  bucket: CreditBucket,
  description: string,
  modelId?: string,
  workspace?: WorkspaceId
): void {
  const safeAmount = Math.max(0, Math.floor(amount));
  if (safeAmount === 0) return;
  const db = ensureDbLoaded();
  const acct = getOrCreateStoredAccount(sessionId);

  if (bucket === 'free_daily') acct.freeDailyCredits += safeAmount;
  else if (bucket === 'premium_daily') acct.premiumDailyCredits += safeAmount;
  else acct.bonusCredits += safeAmount;

  acct.ledger.unshift(
    createLedgerEntry('refund', safeAmount, bucket, description, 'live', modelId, workspace)
  );
  acct.ledger = acct.ledger.slice(0, 120);
  saveDb(db);
}

export function claimDailyRefill(sessionId: string): {
  ok: boolean;
  message: string;
  state: AccountState;
} {
  const db = ensureDbLoaded();
  const acct = getOrCreateStoredAccount(sessionId);
  const lastResetMs = Date.parse(acct.lastDailyResetAt) || 0;
  const nextResetMs = lastResetMs + DAY_MS;

  if (Date.now() < nextResetMs) {
    const hoursLeft = Math.ceil((nextResetMs - Date.now()) / (60 * 60 * 1000));
    return {
      ok: false,
      message: `Next daily refill unlocks in ~${hoursLeft}h.`,
      state: getPublicAccountState(sessionId),
    };
  }

  acct.freeDailyCredits = acct.freeDailyAllowance;
  if (acct.premiumDailyAllowance > 0) {
    acct.premiumDailyCredits = acct.premiumDailyAllowance;
  }
  acct.lastDailyResetAt = new Date().toISOString();
  acct.ledger.unshift(
    createLedgerEntry(
      'daily_claim',
      acct.freeDailyAllowance,
      'free_daily',
      '24-hour daily free credit refill claimed',
      'live'
    )
  );
  if (acct.premiumDailyAllowance > 0) {
    acct.ledger.unshift(
      createLedgerEntry(
        'subscription_credit',
        acct.premiumDailyAllowance,
        'premium_daily',
        'Daily premium subscription allowance refreshed',
        'live'
      )
    );
  }
  acct.ledger = acct.ledger.slice(0, 120);
  saveDb(db);
  return {
    ok: true,
    message: `Refilled ${acct.freeDailyAllowance} free daily credits.`,
    state: getPublicAccountState(sessionId),
  };
}

export function applySubscriptionGrant(
  sessionId: string,
  planId: 'creator_daily' | 'studio_daily',
  dailyAllowance: number,
  bonusGrant: number,
  sourceLabel: string
): AccountState {
  const db = ensureDbLoaded();
  const acct = getOrCreateStoredAccount(sessionId);
  acct.plan = planId;
  acct.premiumDailyAllowance = dailyAllowance;
  acct.premiumDailyCredits = dailyAllowance;
  acct.bonusCredits += bonusGrant;

  acct.ledger.unshift(
    createLedgerEntry(
      'subscription_credit',
      dailyAllowance,
      'premium_daily',
      `${sourceLabel}: ${planId === 'studio_daily' ? 'Studio Daily' : 'Creator Daily'} allowance activated`,
      'demo-fallback'
    )
  );
  if (bonusGrant > 0) {
    acct.ledger.unshift(
      createLedgerEntry(
        'bonus_grant',
        bonusGrant,
        'bonus',
        `${sourceLabel}: onboarding bonus credits`,
        'demo-fallback'
      )
    );
  }
  acct.ledger = acct.ledger.slice(0, 120);
  saveDb(db);
  return getPublicAccountState(sessionId);
}

// --- Server-side Encrypted BYOK Vault ---

function encryptSecret(plaintext: string): EncryptedSecret {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', VAULT_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
    last4: plaintext.slice(-4),
    updatedAt: new Date().toISOString(),
  };
}

export function setByokKey(sessionId: string, provider: string, rawKey: string): ByokKeySummary[] {
  const trimmed = rawKey.trim();
  const validProvider = BYOK_PROVIDERS.find((p) => p.provider === provider);
  if (!validProvider) {
    throw new Error(`Unsupported BYOK provider: ${provider}`);
  }
  if (trimmed.length < 10) {
    throw new Error('API key appears too short. Paste a valid provider key.');
  }
  let userVault = memoryVault.get(sessionId);
  if (!userVault) {
    userVault = new Map();
    memoryVault.set(sessionId, userVault);
  }
  userVault.set(provider, encryptSecret(trimmed));
  return listByokKeys(sessionId);
}

export function deleteByokKey(sessionId: string, provider: string): ByokKeySummary[] {
  const userVault = memoryVault.get(sessionId);
  if (userVault) {
    userVault.delete(provider);
  }
  return listByokKeys(sessionId);
}

export function listByokKeys(sessionId: string): ByokKeySummary[] {
  const userVault = memoryVault.get(sessionId);
  return BYOK_PROVIDERS.map((entry) => {
    const saved = userVault?.get(entry.provider);
    const serverEnvPresent = Boolean(process.env[entry.envKey]?.trim());
    return {
      provider: entry.provider,
      envKey: entry.envKey,
      configured: Boolean(saved) || serverEnvPresent,
      last4: saved ? saved.last4 : serverEnvPresent ? 'env' : null,
      updatedAt: saved ? saved.updatedAt : null,
      supportedModalities: entry.supportedModalities,
    };
  });
}

export function isValidSessionId(value: unknown): value is string {
  return typeof value === 'string' && /^end_[a-f0-9]{24}$/.test(value);
}

export function mintSessionId(): string {
  return `end_${crypto.randomBytes(12).toString('hex')}`;
}
