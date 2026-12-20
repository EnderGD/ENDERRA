import React, { useEffect, useState } from 'react';
import { Check, KeyRound, Loader2, Lock, Trash2 } from 'lucide-react';
import {
  DEFAULT_ECONOMICS_INPUTS,
  calculateUnitEconomics,
  type EconomicsInputs,
} from '../shared/economics';
import type {
  AccountState,
  ByokKeySummary,
  CheckoutStubResponse,
} from '../shared/types';
import {
  claimDailyCredits,
  createCheckoutStub,
  removeByokKey,
  saveByokKey,
  simulateBillingWebhook,
} from '../lib/api';
import { MetaRow, ModeTextTag, formatCountdown } from './StudioPrimitives';

export function CreditsWorkspace({
  account,
  byokKeys,
  onAccountUpdate,
  onByokKeysUpdate,
}: {
  account: AccountState;
  byokKeys: ByokKeySummary[];
  onAccountUpdate: (next: AccountState) => void;
  onByokKeysUpdate: (next: ByokKeySummary[]) => void;
}) {
  const [nowMs, setNowMs] = useState(Date.now());
  const [claiming, setClaiming] = useState(false);
  const [claimMsg, setClaimMsg] = useState<string | null>(null);
  const [founderMode, setFounderMode] = useState(false);
  const [econ, setEcon] = useState<EconomicsInputs>(DEFAULT_ECONOMICS_INPUTS);

  const [selectedProvider, setSelectedProvider] = useState(byokKeys[0]?.provider || 'OpenAI');
  const [keyDraft, setKeyDraft] = useState('');
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultMsg, setVaultMsg] = useState<string | null>(null);
  const [vaultErr, setVaultErr] = useState<string | null>(null);

  const [checkoutStub, setCheckoutStub] = useState<CheckoutStubResponse | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [webhookBusy, setWebhookBusy] = useState(false);
  const [checkoutMsg, setCheckoutMsg] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const totalCredits =
    account.freeDailyCredits + account.premiumDailyCredits + account.bonusCredits;
  const economics = calculateUnitEconomics(econ);

  const handleClaim = async () => {
    setClaiming(true);
    setClaimMsg(null);
    try {
      const res = await claimDailyCredits();
      onAccountUpdate(res.state);
      setClaimMsg(res.message);
    } catch (err) {
      setClaimMsg(err instanceof Error ? err.message : 'Unable to claim refill yet.');
    } finally {
      setClaiming(false);
    }
  };

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setVaultBusy(true);
    setVaultErr(null);
    setVaultMsg(null);
    try {
      const res = await saveByokKey(selectedProvider, keyDraft);
      onByokKeysUpdate(res.keys);
      setKeyDraft('');
      setVaultMsg(res.message);
    } catch (err) {
      setVaultErr(err instanceof Error ? err.message : 'Could not save key.');
    } finally {
      setVaultBusy(false);
    }
  };

  const handleRemoveKey = async (provider: string) => {
    setVaultBusy(true);
    setVaultErr(null);
    try {
      const res = await removeByokKey(provider);
      onByokKeysUpdate(res.keys);
      setVaultMsg(`Removed ${provider} key from server session vault.`);
    } catch (err) {
      setVaultErr(err instanceof Error ? err.message : 'Could not remove key.');
    } finally {
      setVaultBusy(false);
    }
  };

  const handleOpenCheckoutStub = async (planId: 'creator_daily' | 'studio_daily') => {
    setCheckoutBusy(true);
    setCheckoutMsg(null);
    try {
      const stub = await createCheckoutStub(planId);
      setCheckoutStub(stub);
    } catch (err) {
      setCheckoutMsg(err instanceof Error ? err.message : 'Could not open checkout stub.');
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleSimulateWebhook = async () => {
    if (!checkoutStub) return;
    setWebhookBusy(true);
    setCheckoutMsg(null);
    try {
      const res = await simulateBillingWebhook(checkoutStub.planId);
      onAccountUpdate(res.account);
      setCheckoutMsg(res.message);
    } catch (err) {
      setCheckoutMsg(err instanceof Error ? err.message : 'Webhook simulation failed.');
    } finally {
      setWebhookBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-hairline pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Credits, plans & BYOK vault
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted">
            Balances, daily refills, and ledger entries are enforced strictly on the server so credits cannot be altered from browser DevTools.
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink shrink-0 whitespace-nowrap">
          <input
            type="checkbox"
            checked={founderMode}
            onChange={(e) => setFounderMode(e.target.checked)}
            className="h-4 w-4 accent-[#d8a24a]"
          />
          <span>Founder Mode (Economics)</span>
        </label>
      </div>

      {/* Balance Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border border-hairline bg-surface p-5">
          <div className="text-xs text-muted">Total available</div>
          <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-ink">
            {totalCredits}
            <span className="ml-1 text-sm font-normal text-subtle">cr</span>
          </div>
          <div className="mt-2 text-xs text-subtle">Plan: {account.plan.replace('_', ' ')}</div>
        </div>
        <div className="rounded-lg border border-hairline bg-surface p-5">
          <div className="text-xs text-muted">Free daily credits</div>
          <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-ink">
            {account.freeDailyCredits}
            <span className="ml-1 text-sm font-normal text-subtle">/ {account.freeDailyAllowance}</span>
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-subtle">
            Reset: {formatCountdown(account.nextDailyResetAt, nowMs)}
          </div>
        </div>
        <div className="rounded-lg border border-hairline bg-surface p-5">
          <div className="text-xs text-muted">Premium daily allowance</div>
          <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-ink">
            {account.premiumDailyCredits}
            <span className="ml-1 text-sm font-normal text-subtle">
              / {account.premiumDailyAllowance}
            </span>
          </div>
          <div className="mt-2 text-xs text-subtle">Daily subscription tier</div>
        </div>
        <div className="rounded-lg border border-hairline bg-surface p-5 flex flex-col justify-between gap-3">
          <div>
            <div className="text-xs text-muted">Bonus reserve</div>
            <div className="mt-2 font-mono text-3xl font-semibold tabular-nums text-ink">
              {account.bonusCredits}
              <span className="ml-1 text-sm font-normal text-subtle">cr</span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClaim}
            disabled={claiming}
            className="w-full rounded-md border border-hairline bg-elevated px-3 py-1.5 text-xs font-medium text-ink hover:border-accent/60 transition-colors disabled:opacity-60"
          >
            {claiming ? 'Checking timer...' : 'Claim daily refill'}
          </button>
        </div>
      </div>

      {claimMsg && (
        <div className="rounded-lg border border-hairline bg-surface px-4 py-2.5 text-xs text-muted">
          {claimMsg}
        </div>
      )}

      {/* Founder Mode Unit Economics Simulator */}
      {founderMode && (
        <section className="rounded-lg border border-accent/40 bg-surface p-6 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-hairline pb-4">
            <div>
              <h2 className="text-lg font-semibold text-ink">
                Profitability & unit-economics simulator
              </h2>
              <p className="mt-1 text-xs text-muted">
                Model free-to-paid conversion, credit burn, and upstream API cost per generation before committing to paid pricing.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEcon(DEFAULT_ECONOMICS_INPUTS)}
              className="text-xs text-accent hover:text-accent-hover whitespace-nowrap"
            >
              Reset defaults
            </button>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
              <EconField
                id="econ-mau"
                label="Monthly active users"
                value={econ.totalMonthlyActiveUsers}
                step={100}
                onChange={(v) => setEcon({ ...econ, totalMonthlyActiveUsers: v })}
              />
              <EconField
                id="econ-conv"
                label="Free-to-paid conversion (%)"
                value={econ.freeToPaidConversionPct}
                step={0.5}
                onChange={(v) => setEcon({ ...econ, freeToPaidConversionPct: v })}
              />
              <EconField
                id="econ-price"
                label="Monthly Pro price ($)"
                value={econ.monthlyProPriceUsd}
                step={1}
                onChange={(v) => setEcon({ ...econ, monthlyProPriceUsd: v })}
              />
              <EconField
                id="econ-days"
                label="Active days / user / month"
                value={econ.daysActivePerMonth}
                step={1}
                onChange={(v) => setEcon({ ...econ, daysActivePerMonth: v })}
              />
              <EconField
                id="econ-free-cr"
                label="Avg credits / day (free user)"
                value={econ.avgDailyCreditsUsedFree}
                step={1}
                onChange={(v) => setEcon({ ...econ, avgDailyCreditsUsedFree: v })}
              />
              <EconField
                id="econ-paid-cr"
                label="Avg credits / day (paid user)"
                value={econ.avgDailyCreditsUsedPaid}
                step={2}
                onChange={(v) => setEcon({ ...econ, avgDailyCreditsUsedPaid: v })}
              />
              <EconField
                id="econ-unit"
                label="Avg API cost / credit ($)"
                value={econ.avgApiCostPerCreditUsd}
                step={0.001}
                onChange={(v) => setEcon({ ...econ, avgApiCostPerCreditUsd: v })}
              />
              <EconField
                id="econ-infra"
                label="Fixed infra / hosting ($/mo)"
                value={econ.fixedInfraCostUsd}
                step={10}
                onChange={(v) => setEcon({ ...econ, fixedInfraCostUsd: v })}
              />
            </div>

            <div className="rounded-lg border border-hairline bg-elevated p-5 space-y-4 lg:col-span-5">
              <div className="flex items-baseline justify-between border-b border-hairline pb-3">
                <span className="text-xs text-muted">Estimated monthly net</span>
                <span
                  className={`font-mono text-2xl font-semibold tabular-nums ${
                    economics.netProfitUsd >= 0 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {economics.netProfitUsd >= 0 ? '+' : '-'}$
                  {Math.abs(economics.netProfitUsd).toLocaleString(undefined, {
                    maximumFractionDigits: 0,
                  })}
                </span>
              </div>
              <div className="space-y-2.5 text-xs">
                <EconRow label="Paying subscribers" value={economics.payingUsers.toLocaleString()} />
                <EconRow
                  label="Gross monthly revenue"
                  value={`$${economics.grossRevenueUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}`}
                />
                <EconRow
                  label="Free-user API burn"
                  value={`-$${economics.freeUserApiCostUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}`}
                />
                <EconRow
                  label="Paid-user API burn"
                  value={`-$${economics.paidUserApiCostUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}`}
                />
                <EconRow
                  label="Payment processing fees"
                  value={`-$${economics.paymentFeesUsd.toLocaleString(undefined, { maximumFractionDigits: 0 })}`}
                />
                <EconRow
                  label="Gross margin"
                  value={`${economics.grossMarginPct.toFixed(1)}%`}
                />
                <EconRow
                  label="Break-even conversion"
                  value={`${economics.breakEvenConversionPct.toFixed(2)}%`}
                />
                <EconRow
                  label="ARPU (blended)"
                  value={`$${economics.arpuUsd.toFixed(2)}`}
                />
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Daily Credit Subscription Previews & Checkout Stub */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-ink">Premium daily credit plans (preview)</h2>
          <p className="text-xs text-muted mt-1">
            No real billing is connected. Clicking a plan creates a checkout blueprint and sample HMAC webhook event for{' '}
            <code className="font-mono text-ink">/api/webhooks/billing</code>.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <PlanCard
            title="Creator Daily"
            audience="For solo makers & daily verifier checks"
            price="$19"
            allowance="120 credits / day + 60 bonus"
            features={[
              'Live Gemini prompt direction & 5-pass verification',
              'Server-verified daily refill timer',
              'BYOK vault routing for external adapters',
            ]}
            busy={checkoutBusy}
            onSelect={() => handleOpenCheckoutStub('creator_daily')}
          />
          <PlanCard
            title="Studio Daily"
            audience="For heavy creative teams & batch audits"
            price="$49"
            allowance="400 credits / day + 200 bonus"
            features={[
              'Priority routing across 34 model adapter slots',
              'Stem exports & dubbing disclosure audit logs',
              'Ready for live Stripe/webhook HMAC secret',
            ]}
            busy={checkoutBusy}
            onSelect={() => handleOpenCheckoutStub('studio_daily')}
          />
        </div>

        {checkoutStub && (
          <div className="rounded-lg border border-hairline bg-surface p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-ink">
                  Checkout stub created: {checkoutStub.planName} (${checkoutStub.priceUsdMonthly}/mo)
                </div>
                <MetaRow
                  items={[
                    `Session: ${checkoutStub.sessionId}`,
                    `Webhook: ${checkoutStub.webhookEndpoint}`,
                    `${checkoutStub.dailyCreditAllowance} cr/day`,
                  ]}
                />
              </div>
              <button
                type="button"
                onClick={handleSimulateWebhook}
                disabled={webhookBusy}
                className="rounded-md bg-accent px-4 py-2 text-xs font-semibold text-[#0a0c10] hover:bg-accent-hover transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                {webhookBusy ? 'Simulating...' : 'Simulate webhook grant (no charge)'}
              </button>
            </div>
            <p className="text-xs text-muted">{checkoutStub.note}</p>
            <pre className="overflow-x-auto rounded-md border border-hairline bg-canvas p-3 font-mono text-[11px] leading-relaxed text-muted">
              {`POST ${checkoutStub.webhookEndpoint}\nX-Enderra-Signature: ${checkoutStub.signatureHeaderExample}\n\n${JSON.stringify(checkoutStub.sampleEventPayload, null, 2)}`}
            </pre>
            {checkoutMsg && (
              <div className="text-xs text-emerald-400">{checkoutMsg}</div>
            )}
          </div>
        )}
      </section>

      {/* Server-Side BYOK Provider Vault */}
      <section className="rounded-lg border border-hairline bg-surface p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-accent" />
              <h2 className="text-lg font-semibold text-ink">Bring Your Own Key (external adapters)</h2>
            </div>
            <p className="mt-1 text-xs text-muted max-w-2xl">
              Keys submitted here are encrypted in server memory (AES-256-GCM) and never saved in browser localStorage or returned in plaintext. Gemini stays managed automatically via your server environment.
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 text-xs text-muted whitespace-nowrap">
            <Lock className="h-3.5 w-3.5 text-emerald-400" />
            <span>
              Managed Gemini: {account.geminiConfigured ? 'Connected' : 'Not configured'}
            </span>
          </div>
        </div>

        <form onSubmit={handleSaveKey} className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          <div className="sm:col-span-3">
            <label htmlFor="byok-provider" className="sr-only">
              External provider
            </label>
            <select
              id="byok-provider"
              value={selectedProvider}
              onChange={(e) => setSelectedProvider(e.target.value)}
              className="w-full rounded-lg border border-hairline bg-elevated px-3 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
            >
              {byokKeys.map((k) => (
                <option key={k.provider} value={k.provider}>
                  {k.provider}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-6">
            <label htmlFor="byok-value" className="sr-only">
              Provider API key
            </label>
            <input
              id="byok-value"
              type="password"
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              placeholder={`Paste ${selectedProvider} key (encrypted server-side)`}
              className="w-full rounded-lg border border-hairline bg-elevated px-3.5 py-2.5 text-sm text-ink placeholder:text-subtle focus:border-accent focus:outline-none"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={vaultBusy || keyDraft.trim().length < 10}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-[#0a0c10] hover:bg-accent-hover transition-colors disabled:opacity-50"
            >
              {vaultBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              <span>Save to server vault</span>
            </button>
          </div>
        </form>

        {vaultErr && <div className="text-xs text-red-400">{vaultErr}</div>}
        {vaultMsg && <div className="text-xs text-emerald-400">{vaultMsg}</div>}

        <div className="divide-y divide-hairline rounded-lg border border-hairline bg-canvas">
          {byokKeys.map((item) => (
            <div key={item.provider} className="flex items-center justify-between gap-4 px-4 py-3">
              <div className="min-w-0">
                <div className="text-sm font-medium text-ink">{item.provider}</div>
                <MetaRow items={[item.envKey, item.supportedModalities.join(', ')]} />
              </div>
              <div className="flex items-center gap-4 shrink-0">
                <span
                  className={`font-mono text-xs ${
                    item.configured ? 'text-emerald-400' : 'text-subtle'
                  }`}
                >
                  {item.configured ? `Active (${item.last4 === 'env' ? 'server env' : '••••' + item.last4})` : 'Not set'}
                </span>
                {item.configured && item.last4 !== 'env' && (
                  <button
                    type="button"
                    onClick={() => handleRemoveKey(item.provider)}
                    aria-label={`Remove ${item.provider} key`}
                    className="text-subtle hover:text-red-400 transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Server Transaction Ledger */}
      <section className="rounded-lg border border-hairline bg-surface overflow-hidden">
        <div className="flex items-center justify-between border-b border-hairline px-5 py-3.5">
          <h2 className="text-sm font-semibold text-ink">Credit ledger</h2>
          <span className="font-mono text-xs tabular-nums text-subtle">
            {account.ledger.length} entries
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-hairline bg-canvas text-subtle">
              <tr>
                <th className="px-5 py-2.5 font-medium">Description</th>
                <th className="px-5 py-2.5 font-medium">Bucket</th>
                <th className="px-5 py-2.5 font-medium">Mode</th>
                <th className="px-5 py-2.5 font-medium text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {account.ledger.map((tx) => (
                <tr key={tx.id} className="hover:bg-elevated/60 transition-colors">
                  <td className="px-5 py-3 text-ink">
                    <div>{tx.description}</div>
                    <div className="text-[11px] font-mono tabular-nums text-subtle mt-0.5">
                      {new Date(tx.timestamp).toLocaleString()}
                    </div>
                  </td>
                  <td className="px-5 py-3 text-muted whitespace-nowrap">
                    {tx.bucket.replace('_', ' ')}
                  </td>
                  <td className="px-5 py-3 whitespace-nowrap">
                    <ModeTextTag mode={tx.mode} />
                  </td>
                  <td
                    className={`px-5 py-3 text-right font-mono font-medium tabular-nums whitespace-nowrap ${
                      tx.amount >= 0 ? 'text-emerald-400' : 'text-ink'
                    }`}
                  >
                    {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} cr
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function EconField({
  id,
  label,
  value,
  step,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  step: number;
  onChange: (val: number) => void;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs text-muted mb-1">
        {label}
      </label>
      <input
        id={id}
        type="number"
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        className="w-full rounded-md border border-hairline bg-canvas px-3 py-2 font-mono text-sm tabular-nums text-ink focus:border-accent focus:outline-none"
      />
    </div>
  );
}

function EconRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-muted">{label}</span>
      <span className="font-mono tabular-nums text-ink">{value}</span>
    </div>
  );
}

function PlanCard({
  title,
  audience,
  price,
  allowance,
  features,
  busy,
  onSelect,
}: {
  title: string;
  audience: string;
  price: string;
  allowance: string;
  features: string[];
  busy: boolean;
  onSelect: () => void;
}) {
  return (
    <div className="rounded-lg border border-hairline bg-surface p-5 flex flex-col justify-between gap-5">
      <div className="space-y-3">
        <div>
          <h3 className="text-base font-semibold text-ink">{title}</h3>
          <p className="text-xs text-muted mt-0.5">{audience}</p>
        </div>
        <div className="flex items-baseline gap-1">
          <span className="font-mono text-3xl font-semibold tabular-nums text-ink">{price}</span>
          <span className="text-xs text-subtle">/ month (preview)</span>
        </div>
        <div className="text-xs font-mono text-accent">{allowance}</div>
        <ul className="space-y-1.5 pt-1">
          {features.map((f) => (
            <li key={f} className="flex items-start gap-2 text-xs text-muted">
              <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
              <span>{f}</span>
            </li>
          ))}
        </ul>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={onSelect}
        className="w-full rounded-md border border-hairline bg-elevated px-4 py-2.5 text-xs font-semibold text-ink hover:border-accent hover:text-accent transition-colors disabled:opacity-50"
      >
        Preview checkout & webhook
      </button>
    </div>
  );
}
