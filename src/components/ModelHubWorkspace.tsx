import React, { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import {
  MODEL_REGISTRY,
  MODALITY_LABELS,
  filterModels,
} from '../shared/modelRegistry';
import type { ModelModality } from '../shared/types';
import { ModeTextTag } from './StudioPrimitives';

const MODALITY_OPTIONS: Array<ModelModality | 'all'> = [
  'all',
  'text',
  'image',
  'video',
  'song',
  'voice-clone',
  'vocal-translate',
  'verifier',
];

export function ModelHubWorkspace() {
  const [query, setQuery] = useState('');
  const [modality, setModality] = useState<ModelModality | 'all'>('all');
  const [tier, setTier] = useState<'all' | 'free' | 'pro' | 'byok'>('all');
  const [mode, setMode] = useState<'all' | 'live' | 'demo-fallback'>('all');

  const filtered = useMemo(
    () => filterModels(query, modality, tier, mode),
    [query, modality, tier, mode]
  );

  const liveCount = MODEL_REGISTRY.filter((m) => m.mode === 'live').length;
  const fallbackCount = MODEL_REGISTRY.length - liveCount;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-hairline pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Model hub
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted">
            Provider-agnostic adapter catalog spanning {MODEL_REGISTRY.length} model slots ({liveCount} live Gemini routes, {fallbackCount} demo-fallback slots ready for external keys).
          </p>
        </div>
        <div className="font-mono text-xs tabular-nums text-muted shrink-0">
          Showing {filtered.length} / {MODEL_REGISTRY.length} adapters
        </div>
      </div>

      {/* Filters */}
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="relative md:col-span-6">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <label htmlFor="model-search" className="sr-only">
              Search models by name, provider, or ID
            </label>
            <input
              id="model-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search models, providers, or adapter IDs..."
              className="w-full rounded-lg border border-hairline bg-surface pl-9 pr-3.5 py-2.5 text-sm text-ink placeholder:text-subtle focus:border-accent focus:outline-none"
            />
          </div>
          <div className="md:col-span-3">
            <label htmlFor="model-tier" className="sr-only">
              Filter by tier
            </label>
            <select
              id="model-tier"
              value={tier}
              onChange={(e) => setTier(e.target.value as 'all' | 'free' | 'pro' | 'byok')}
              className="w-full rounded-lg border border-hairline bg-surface px-3 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
            >
              <option value="all">All tiers</option>
              <option value="free">Free tier</option>
              <option value="pro">Pro tier</option>
              <option value="byok">BYOK tier</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <label htmlFor="model-mode" className="sr-only">
              Filter by routing mode
            </label>
            <select
              id="model-mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as 'all' | 'live' | 'demo-fallback')}
              className="w-full rounded-lg border border-hairline bg-surface px-3 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
            >
              <option value="all">All route modes</option>
              <option value="live">Live Gemini</option>
              <option value="demo-fallback">Demo fallback</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-hairline bg-surface p-1">
          {MODALITY_OPTIONS.map((mod) => (
            <button
              key={mod}
              type="button"
              onClick={() => setModality(mod)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                modality === mod ? 'bg-elevated text-ink' : 'text-muted hover:text-ink'
              }`}
            >
              {mod === 'all' ? 'All modalities' : MODALITY_LABELS[mod]}
            </button>
          ))}
        </div>
      </div>

      {/* Model Table */}
      <div className="overflow-hidden rounded-lg border border-hairline bg-surface">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-ink">No matching model adapters</p>
            <p className="text-xs text-muted">
              Try clearing your search query or switching back to all modalities.
            </p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setModality('all');
                setTier('all');
                setMode('all');
              }}
              className="mt-2 rounded-md border border-hairline bg-elevated px-3.5 py-1.5 text-xs font-medium text-ink hover:border-accent"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-hairline bg-canvas text-subtle">
                <tr>
                  <th className="px-5 py-3 font-medium">Model / Adapter</th>
                  <th className="px-4 py-3 font-medium">Modality</th>
                  <th className="px-4 py-3 font-medium">Tier</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Latency</th>
                  <th className="px-5 py-3 font-medium text-right">Credit cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {filtered.map((m) => (
                  <tr key={m.id} className="hover:bg-elevated/60 transition-colors">
                    <td className="px-5 py-3.5 max-w-md">
                      <div className="font-medium text-ink">{m.name}</div>
                      <div className="mt-0.5 text-[11px] text-muted">
                        {m.provider} · <span className="font-mono text-subtle">{m.endpointEnvKey}</span>
                      </div>
                      <div className="mt-1 text-[11px] text-subtle">{m.notes}</div>
                    </td>
                    <td className="px-4 py-3.5 text-muted whitespace-nowrap">
                      {MODALITY_LABELS[m.modality]}
                    </td>
                    <td className="px-4 py-3.5 uppercase font-mono text-[11px] text-muted whitespace-nowrap">
                      {m.tier}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <ModeTextTag mode={m.mode} />
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums text-muted whitespace-nowrap">
                      {(m.avgLatencyMs / 1000).toFixed(1)}s
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono font-medium tabular-nums text-ink whitespace-nowrap">
                      {m.creditCost} cr
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
