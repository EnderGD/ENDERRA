import type {
  AccountState,
  ByokKeySummary,
  CheckoutStubResponse,
  GenerationResult,
  VerificationReport,
  VerifyInputKind,
} from '../shared/types';

// Keep session token strictly in memory (never in localStorage) to prevent token tampering
let inMemorySessionId: string | null = null;

async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'ENDERRA-Studio',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (inMemorySessionId) {
    headers.Authorization = `Bearer ${inMemorySessionId}`;
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));
  if (data && data.account && typeof data.account.sessionId === 'string') {
    inMemorySessionId = data.account.sessionId;
  }
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`) as Error & {
      account?: AccountState;
    };
    if (data.account) err.account = data.account;
    throw err;
  }
  return data as T;
}

export function fetchStudioState() {
  return apiFetch<{
    account: AccountState;
    byokKeys: ByokKeySummary[];
    modelsCount: number;
  }>('/api/state');
}

export function claimDailyCredits() {
  return apiFetch<{ ok: boolean; message: string; state: AccountState }>(
    '/api/credits/claim-daily',
    { method: 'POST' }
  );
}

export function saveByokKey(provider: string, apiKey: string) {
  return apiFetch<{ keys: ByokKeySummary[]; message: string }>('/api/vault/keys', {
    method: 'POST',
    body: JSON.stringify({ provider, apiKey }),
  });
}

export function removeByokKey(provider: string) {
  return apiFetch<{ keys: ByokKeySummary[] }>(
    `/api/vault/keys/${encodeURIComponent(provider)}`,
    { method: 'DELETE' }
  );
}

export function expandPrompt(payload: {
  prompt: string;
  target: 'image' | 'video' | 'music' | 'voice';
  style?: string;
}) {
  return apiFetch<{
    expandedPrompt: string;
    notes: string[];
    mode: 'live' | 'demo-fallback';
    engine: string;
    fallbackReason?: string;
    creditsCharged: number;
    account: AccountState;
  }>('/api/gemini/expand-prompt', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function runVerification(payload: {
  inputKind: VerifyInputKind;
  text?: string;
  url?: string;
  fileName?: string;
  mimeType?: string;
  base64Data?: string;
}) {
  return apiFetch<{ report: VerificationReport; account: AccountState }>('/api/verify', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function runStudioGeneration(payload: {
  workspace: 'create' | 'music' | 'voice';
  subMode: string;
  modelId: string;
  prompt: string;
  options?: Record<string, string>;
  consentConfirmed?: boolean;
  watermarkEnabled?: boolean;
}) {
  return apiFetch<{ result: GenerationResult; account: AccountState }>('/api/generate', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function createCheckoutStub(planId: 'creator_daily' | 'studio_daily') {
  return apiFetch<CheckoutStubResponse>('/api/checkout/session', {
    method: 'POST',
    body: JSON.stringify({ planId }),
  });
}

export function simulateBillingWebhook(planId: 'creator_daily' | 'studio_daily') {
  return apiFetch<{ account: AccountState; message: string }>(
    '/api/checkout/simulate-webhook',
    {
      method: 'POST',
      body: JSON.stringify({ planId }),
    }
  );
}
