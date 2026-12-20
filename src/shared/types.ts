export type WorkspaceId =
  | 'create'
  | 'music'
  | 'voice'
  | 'verify'
  | 'credits'
  | 'models';

export type ModelModality =
  | 'text'
  | 'image'
  | 'video'
  | 'song'
  | 'voice-clone'
  | 'vocal-translate'
  | 'verifier';

export type ModelTier = 'free' | 'pro' | 'byok';
export type ModelMode = 'live' | 'demo-fallback';

export interface ModelEntry {
  id: string;
  name: string;
  provider: string;
  modality: ModelModality;
  supportsInput: string[];
  creditCost: number;
  tier: ModelTier;
  endpointEnvKey: string;
  mode: ModelMode;
  avgLatencyMs: number;
  estimatedUnitCostUsd: number;
  notes: string;
}

export type CreditBucket = 'free_daily' | 'premium_daily' | 'bonus';

export type LedgerEntryType =
  | 'deduction'
  | 'refund'
  | 'daily_claim'
  | 'bonus_grant'
  | 'subscription_credit';

export interface LedgerEntry {
  id: string;
  timestamp: string;
  type: LedgerEntryType;
  amount: number;
  bucket: CreditBucket;
  modelId?: string;
  workspace?: WorkspaceId;
  description: string;
  mode: ModelMode;
}

export interface AccountState {
  sessionId: string;
  plan: 'free' | 'creator_daily' | 'studio_daily';
  freeDailyCredits: number;
  freeDailyAllowance: number;
  premiumDailyCredits: number;
  premiumDailyAllowance: number;
  bonusCredits: number;
  lastDailyResetAt: string;
  nextDailyResetAt: string;
  canClaimDaily: boolean;
  ledger: LedgerEntry[];
  geminiConfigured: boolean;
}

export interface ByokKeySummary {
  provider: string;
  envKey: string;
  configured: boolean;
  last4: string | null;
  updatedAt: string | null;
  supportedModalities: ModelModality[];
}

export type VerifyInputKind = 'text' | 'image' | 'video' | 'audio';

export interface ForensicMetadataCheck {
  label: string;
  status: 'pass' | 'warning' | 'flagged' | 'unavailable';
  detail: string;
}

export interface VerificationPassResult {
  passNumber: number;
  name: string;
  engine: string;
  mode: ModelMode;
  score: number;
  confidence: 'Low' | 'Moderate' | 'High';
  summary: string;
  signals: string[];
}

export interface VerificationReport {
  id: string;
  createdAt: string;
  inputKind: VerifyInputKind;
  sourceLabel: string;
  mode: ModelMode;
  overallRiskScore: number;
  confidenceBand: 'Low' | 'Moderate' | 'High';
  verdictLabel: string;
  passesCompleted: number;
  passes: VerificationPassResult[];
  signalBreakdown: {
    label: string;
    score: number;
    interpretation: string;
  }[];
  metadataChecks: ForensicMetadataCheck[];
  executiveSummary: string;
  falsePositiveNotes: string[];
  recommendedNextSteps: string[];
  disclaimer: string;
  creditsCharged: number;
  fallbackReason?: string;
}

export interface GenerationResult {
  id: string;
  createdAt: string;
  workspace: 'create' | 'music' | 'voice';
  subMode: string;
  modelId: string;
  modelName: string;
  provider: string;
  prompt: string;
  mode: ModelMode;
  creditsCharged: number;
  previewAssetUrl?: string;
  durationLabel?: string;
  dimensionsLabel?: string;
  watermarkApplied?: boolean;
  disclosureLabel?: string;
  summary: string;
  metadata: Record<string, string>;
}

export interface CheckoutStubResponse {
  sessionId: string;
  planId: 'creator_daily' | 'studio_daily';
  planName: string;
  priceUsdMonthly: number;
  dailyCreditAllowance: number;
  webhookEndpoint: string;
  sampleEventPayload: Record<string, unknown>;
  signatureHeaderExample: string;
  note: string;
}
