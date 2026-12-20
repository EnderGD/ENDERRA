import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  applySubscriptionGrant,
  claimDailyRefill,
  consumeCredits,
  deleteByokKey,
  getPublicAccountState,
  isValidSessionId,
  listByokKeys,
  mintSessionId,
  refundCredits,
  setByokKey,
} from './server/store';
import { expandPromptWithRouter, runMultiPassVerification } from './server/router';
import { MODEL_REGISTRY, getModelById } from './src/shared/modelRegistry';
import type { CheckoutStubResponse, GenerationResult, VerifyInputKind } from './src/shared/types';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '16mb' }));

const COOKIE_NAME = 'enderra_session';
const PLAN_CONFIG = {
  creator_daily: {
    planName: 'Creator Daily',
    priceUsdMonthly: 19,
    dailyCreditAllowance: 120,
    bonusGrant: 60,
  },
  studio_daily: {
    planName: 'Studio Daily',
    priceUsdMonthly: 49,
    dailyCreditAllowance: 400,
    bonusGrant: 200,
  },
} as const;

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

function resolveSessionId(req: express.Request, res: express.Response): string {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (isValidSessionId(bearer)) return bearer;
  }

  const cookies = parseCookies(req.headers.cookie);
  const cookieSid = cookies[COOKIE_NAME];
  if (isValidSessionId(cookieSid)) return cookieSid;

  const newSid = mintSessionId();
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader(
    'Set-Cookie',
    isHttps
      ? `${COOKIE_NAME}=${newSid}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=2592000`
      : `${COOKIE_NAME}=${newSid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`
  );
  return newSid;
}

// Guard mutation routes with simple origin verification when Cookie auth is used
function verifyOriginHeader(req: express.Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  if (req.headers['x-requested-with'] === 'ENDERRA-Studio') return true;
  try {
    const originHost = new URL(origin).host;
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    return originHost === reqHost || originHost.startsWith('localhost:') || originHost.startsWith('127.0.0.1:');
  } catch {
    return false;
  }
}

app.use('/api', (req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !req.path.startsWith('/webhooks/')) {
    if (!verifyOriginHeader(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
  }
  next();
});

// --- API ROUTES ---

app.get('/api/state', (req, res) => {
  const sessionId = resolveSessionId(req, res);
  res.json({
    account: getPublicAccountState(sessionId),
    byokKeys: listByokKeys(sessionId),
    modelsCount: MODEL_REGISTRY.length,
  });
});

app.post('/api/credits/claim-daily', (req, res) => {
  const sessionId = resolveSessionId(req, res);
  const result = claimDailyRefill(sessionId);
  res.status(result.ok ? 200 : 429).json(result);
});

app.get('/api/vault/keys', (req, res) => {
  const sessionId = resolveSessionId(req, res);
  res.json({ keys: listByokKeys(sessionId) });
});

app.post('/api/vault/keys', (req, res) => {
  const sessionId = resolveSessionId(req, res);
  const { provider, apiKey } = req.body ?? {};
  if (typeof provider !== 'string' || typeof apiKey !== 'string') {
    res.status(400).json({ error: 'Provider name and API key string are required.' });
    return;
  }
  try {
    const keys = setByokKey(sessionId, provider, apiKey);
    res.json({ keys, message: `${provider} key encrypted in server vault (session memory).` });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save key.' });
  }
});

app.delete('/api/vault/keys/:provider', (req, res) => {
  const sessionId = resolveSessionId(req, res);
  const keys = deleteByokKey(sessionId, decodeURIComponent(req.params.provider));
  res.json({ keys });
});

app.post('/api/gemini/expand-prompt', async (req, res) => {
  const sessionId = resolveSessionId(req, res);
  const { prompt, target, style } = req.body ?? {};
  if (typeof prompt !== 'string' || prompt.trim().length < 4) {
    res.status(400).json({ error: 'Enter at least 4 characters before expanding your prompt.' });
    return;
  }
  const safeTarget = ['image', 'video', 'music', 'voice'].includes(target) ? target : 'image';
  const model = getModelById('gemini-helium-text')!;
  const debit = consumeCredits(
    sessionId,
    model.creditCost,
    `Prompt expansion (${safeTarget})`,
    process.env.GEMINI_API_KEY?.trim() ? 'live' : 'demo-fallback',
    model.id,
    safeTarget === 'music' ? 'music' : safeTarget === 'voice' ? 'voice' : 'create'
  );

  if (!debit.ok) {
    res.status(402).json({ error: debit.error, account: getPublicAccountState(sessionId) });
    return;
  }

  try {
    const result = await expandPromptWithRouter({
      prompt: prompt.trim().slice(0, 1500),
      target: safeTarget,
      style: typeof style === 'string' ? style.slice(0, 120) : undefined,
    });
    res.json({
      ...result,
      creditsCharged: model.creditCost,
      account: getPublicAccountState(sessionId),
    });
  } catch (err) {
    refundCredits(
      sessionId,
      model.creditCost,
      debit.bucket,
      'Automatic refund: prompt expansion failed',
      model.id
    );
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Prompt expansion failed.',
      account: getPublicAccountState(sessionId),
    });
  }
});

app.post('/api/verify', async (req, res) => {
  const sessionId = resolveSessionId(req, res);
  const { inputKind, text, url, fileName, mimeType, base64Data } = req.body ?? {};
  const validKinds: VerifyInputKind[] = ['text', 'image', 'video', 'audio'];
  if (!validKinds.includes(inputKind)) {
    res.status(400).json({ error: 'Select a valid input type: text, image, video, or audio.' });
    return;
  }

  const hasText = typeof text === 'string' && text.trim().length > 0;
  const hasUrl = typeof url === 'string' && url.trim().length > 0;
  const hasFile = typeof base64Data === 'string' && base64Data.length > 0;

  if (!hasText && !hasUrl && !hasFile) {
    res.status(400).json({ error: 'Paste text, enter a URL, or upload a file to run verification.' });
    return;
  }

  if (inputKind === 'text' && hasText && text.trim().length < 25) {
    res.status(400).json({ error: 'Provide at least 25 characters of text for meaningful multi-pass analysis.' });
    return;
  }

  if (hasUrl) {
    try {
      const parsed = new URL(url.trim());
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        res.status(400).json({ error: 'Only http:// and https:// URLs are supported.' });
        return;
      }
    } catch {
      res.status(400).json({ error: 'Enter a valid URL starting with https:// or http://.' });
      return;
    }
  }

  const modelMap: Record<VerifyInputKind, string> = {
    text: 'enderra-multipass-text',
    image: 'enderra-multipass-vision',
    video: 'enderra-multipass-video',
    audio: 'enderra-multipass-audio',
  };
  const safeInputKind = inputKind as VerifyInputKind;
  const verifierModel = getModelById(modelMap[safeInputKind])!;
  const debit = consumeCredits(
    sessionId,
    verifierModel.creditCost,
    `5-Pass AI Verification (${safeInputKind})`,
    process.env.GEMINI_API_KEY?.trim() ? 'live' : 'demo-fallback',
    verifierModel.id,
    'verify'
  );

  if (!debit.ok) {
    res.status(402).json({ error: debit.error, account: getPublicAccountState(sessionId) });
    return;
  }

  try {
    const report = await runMultiPassVerification({
      inputKind: safeInputKind,
      text: hasText ? text.trim().slice(0, 20000) : undefined,
      url: hasUrl ? url.trim().slice(0, 1000) : undefined,
      fileName: typeof fileName === 'string' ? fileName.slice(0, 200) : undefined,
      mimeType: typeof mimeType === 'string' ? mimeType.slice(0, 120) : undefined,
      base64Data: hasFile ? base64Data : undefined,
      creditsCharged: verifierModel.creditCost,
    });
    res.json({
      report,
      account: getPublicAccountState(sessionId),
    });
  } catch (err) {
    refundCredits(
      sessionId,
      verifierModel.creditCost,
      debit.bucket,
      'Automatic refund: verifier error',
      verifierModel.id,
      'verify'
    );
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Verification failed.',
      account: getPublicAccountState(sessionId),
    });
  }
});

app.post('/api/generate', (req, res) => {
  const sessionId = resolveSessionId(req, res);
  const {
    workspace,
    subMode,
    modelId,
    prompt,
    options,
    consentConfirmed,
    watermarkEnabled,
  } = req.body ?? {};

  if (!['create', 'music', 'voice'].includes(workspace)) {
    res.status(400).json({ error: 'Invalid workspace.' });
    return;
  }

  const model = getModelById(typeof modelId === 'string' ? modelId : '');
  if (!model) {
    res.status(400).json({ error: 'Unknown model ID selected.' });
    return;
  }

  if (typeof prompt !== 'string' || prompt.trim().length < 4) {
    res.status(400).json({ error: 'Enter a clear prompt or script before generating.' });
    return;
  }

  // Server-enforced Voice Clone & Dubbing consent guardrail
  if (workspace === 'voice' && consentConfirmed !== true) {
    res.status(400).json({
      error: 'Speaker consent confirmation is mandatory before generating cloned voices or vocal translations.',
    });
    return;
  }

  const debit = consumeCredits(
    sessionId,
    model.creditCost,
    `${model.name} (${String(subMode || workspace)})`,
    'demo-fallback',
    model.id,
    workspace
  );

  if (!debit.ok) {
    res.status(402).json({ error: debit.error, account: getPublicAccountState(sessionId) });
    return;
  }

  const safeOptions = options && typeof options === 'object' ? (options as Record<string, string>) : {};
  const result: GenerationResult = {
    id: `gen_${crypto.randomBytes(6).toString('hex')}`,
    createdAt: new Date().toISOString(),
    workspace,
    subMode: String(subMode || model.modality),
    modelId: model.id,
    modelName: model.name,
    provider: model.provider,
    prompt: prompt.trim().slice(0, 1200),
    mode: 'demo-fallback',
    creditsCharged: model.creditCost,
    durationLabel:
      workspace === 'music'
        ? safeOptions.duration || '02:48'
        : workspace === 'voice'
          ? '00:24'
          : subMode?.toString().includes('video')
            ? safeOptions.duration || '00:08'
            : undefined,
    dimensionsLabel:
      workspace === 'create'
        ? safeOptions.aspectRatio || '16:9'
        : undefined,
    watermarkApplied: workspace === 'voice' ? Boolean(watermarkEnabled) : false,
    disclosureLabel:
      workspace === 'voice'
        ? watermarkEnabled
          ? 'Audible + metadata synthetic voice disclosure applied'
          : 'Disclosure disabled by user (consent recorded)'
        : undefined,
    summary:
      'Simulated studio output generated via demo-fallback adapter. Connect and test the corresponding live API key when ready to route production media.',
    metadata: {
      routeStatus: 'demo-fallback',
      endpointEnvKey: model.endpointEnvKey,
      ...safeOptions,
    },
  };

  res.json({
    result,
    account: getPublicAccountState(sessionId),
  });
});

// Checkout stub & webhook blueprint
app.post('/api/checkout/session', (req, res) => {
  const sessionId = resolveSessionId(req, res);
  const { planId } = req.body ?? {};
  if (planId !== 'creator_daily' && planId !== 'studio_daily') {
    res.status(400).json({ error: 'Choose either creator_daily or studio_daily.' });
    return;
  }
  const safePlanId = planId as 'creator_daily' | 'studio_daily';
  const plan = PLAN_CONFIG[safePlanId];
  const checkoutSessionId = `cs_stub_${crypto.randomBytes(8).toString('hex')}`;
  const samplePayload = {
    id: `evt_${crypto.randomBytes(6).toString('hex')}`,
    type: 'checkout.session.completed',
    created: Math.floor(Date.now() / 1000),
    data: {
      object: {
        id: checkoutSessionId,
        mode: 'subscription',
        client_reference_id: sessionId,
        metadata: { planId: safePlanId, dailyCreditAllowance: plan.dailyCreditAllowance },
        amount_total: plan.priceUsdMonthly * 100,
        currency: 'usd',
        payment_status: 'paid',
      },
    },
  };

  const payloadString = JSON.stringify(samplePayload);
  const secretPreview = process.env.BILLING_WEBHOOK_SECRET?.trim() || 'demo_preview_secret';
  const sig = crypto.createHmac('sha256', secretPreview).update(payloadString).digest('hex');

  const response: CheckoutStubResponse = {
    sessionId: checkoutSessionId,
    planId,
    planName: plan.planName,
    priceUsdMonthly: plan.priceUsdMonthly,
    dailyCreditAllowance: plan.dailyCreditAllowance,
    webhookEndpoint: '/api/webhooks/billing',
    sampleEventPayload: samplePayload,
    signatureHeaderExample: `t=${Math.floor(Date.now() / 1000)},v1=${sig.slice(0, 24)}...`,
    note: 'Preview checkout blueprint only — no real payment is collected. Trigger the simulated webhook test to preview daily subscription credits.',
  };

  res.json(response);
});

app.post('/api/checkout/simulate-webhook', (req, res) => {
  const sessionId = resolveSessionId(req, res);
  const { planId } = req.body ?? {};
  if (planId !== 'creator_daily' && planId !== 'studio_daily') {
    res.status(400).json({ error: 'Invalid planId.' });
    return;
  }
  const safePlanId = planId as 'creator_daily' | 'studio_daily';
  const plan = PLAN_CONFIG[safePlanId];
  const state = applySubscriptionGrant(
    sessionId,
    safePlanId,
    plan.dailyCreditAllowance,
    plan.bonusGrant,
    'Simulated webhook'
  );
  res.json({
    account: state,
    message: `Simulated checkout.session.completed webhook processed for ${plan.planName}. No card charged.`,
  });
});

// Production webhook handler design (HMAC-verified)
app.post('/api/webhooks/billing', (req, res) => {
  const secret = process.env.BILLING_WEBHOOK_SECRET?.trim();
  if (!secret) {
    res.status(503).json({
      error: 'BILLING_WEBHOOK_SECRET is not configured yet. Configure it in Settings > Secrets for live webhook ingestion.',
    });
    return;
  }
  const providedSig = String(req.headers['x-enderra-signature'] || '');
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(JSON.stringify(req.body ?? {}))
    .digest('hex');

  const sigBuf = Buffer.from(providedSig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    res.status(401).json({ error: 'Invalid webhook signature.' });
    return;
  }

  const evt = req.body as {
    type?: string;
    data?: {
      object?: {
        client_reference_id?: string;
        metadata?: { planId?: 'creator_daily' | 'studio_daily' };
      };
    };
  };

  if (evt.type === 'checkout.session.completed' || evt.type === 'invoice.paid') {
    const targetSession = evt.data?.object?.client_reference_id;
    const planId = evt.data?.object?.metadata?.planId;
    if (isValidSessionId(targetSession) && (planId === 'creator_daily' || planId === 'studio_daily')) {
      const plan = PLAN_CONFIG[planId];
      applySubscriptionGrant(
        targetSession,
        planId,
        plan.dailyCreditAllowance,
        plan.bonusGrant,
        'Verified billing webhook'
      );
    }
  }

  res.json({ received: true });
});

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ENDERRA server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ENDERRA server:', err);
  process.exit(1);
});
