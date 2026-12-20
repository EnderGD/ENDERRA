import React, { useMemo, useState } from 'react';
import { ArrowRight, Loader2, Upload, Wand2 } from 'lucide-react';
import { MODEL_REGISTRY } from '../shared/modelRegistry';
import type { AccountState, GenerationResult } from '../shared/types';
import { expandPrompt, runStudioGeneration } from '../lib/api';
import { CostLabel, MetaRow, ModeTextTag, SafeStudioImage } from './StudioPrimitives';

type CreateSubMode = 'text-to-image' | 'image-to-image' | 'text-to-video' | 'image-to-video';

const SUB_MODES: Array<{ id: CreateSubMode; label: string; modality: 'image' | 'video' }> = [
  { id: 'text-to-image', label: 'Text to Image', modality: 'image' },
  { id: 'image-to-image', label: 'Image to Image', modality: 'image' },
  { id: 'text-to-video', label: 'Text to Video', modality: 'video' },
  { id: 'image-to-video', label: 'Image to Video', modality: 'video' },
];

const PREVIEW_IMAGE_ASSET = '/src/assets/images/enderra_create_image_preview_1797759990354.jpg';
const PREVIEW_VIDEO_ASSET = '/src/assets/images/enderra_create_video_preview_1797759991411.jpg';

export function CreateWorkspace({
  account,
  onAccountUpdate,
  onNavigateModels,
}: {
  account: AccountState;
  onAccountUpdate: (next: AccountState) => void;
  onNavigateModels: () => void;
}) {
  const [subMode, setSubMode] = useState<CreateSubMode>('text-to-image');
  const activeMeta = SUB_MODES.find((m) => m.id === subMode)!;
  const availableModels = useMemo(
    () => MODEL_REGISTRY.filter((m) => m.modality === activeMeta.modality),
    [activeMeta.modality]
  );
  const [selectedModelId, setSelectedModelId] = useState<string>('nano-banana-lite-img');
  const [prompt, setPrompt] = useState(
    'Minimalist brutalist concrete gallery at blue hour, warm interior tungsten light reflecting across shallow obsidian water.'
  );
  const [stylePreset, setStylePreset] = useState('Editorial medium-format');
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [duration, setDuration] = useState('00:08');
  const [referenceName, setReferenceName] = useState<string>('');
  const [expanding, setExpanding] = useState(false);
  const [expansionNotes, setExpansionNotes] = useState<string[]>([]);
  const [expansionMode, setExpansionMode] = useState<'live' | 'demo-fallback' | null>(null);
  const [expansionNotice, setExpansionNotice] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<GenerationResult[]>([]);

  const selectedModel =
    availableModels.find((m) => m.id === selectedModelId) || availableModels[0];

  const handleSubModeChange = (next: CreateSubMode) => {
    setSubMode(next);
    const mod = SUB_MODES.find((s) => s.id === next)!.modality;
    const first = MODEL_REGISTRY.find((m) => m.modality === mod);
    if (first) setSelectedModelId(first.id);
    setError(null);
  };

  const handleExpand = async () => {
    if (prompt.trim().length < 4) {
      setError('Enter a short creative brief before expanding.');
      return;
    }
    setExpanding(true);
    setError(null);
    setExpansionNotice(null);
    try {
      const res = await expandPrompt({
        prompt,
        target: activeMeta.modality,
        style: stylePreset,
      });
      setPrompt(res.expandedPrompt);
      setExpansionNotes(res.notes);
      setExpansionMode(res.mode);
      setExpansionNotice(res.fallbackReason || null);
      onAccountUpdate(res.account);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to expand prompt.');
    } finally {
      setExpanding(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (prompt.trim().length < 4) {
      setError('Describe the scene or shot before generating.');
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const res = await runStudioGeneration({
        workspace: 'create',
        subMode,
        modelId: selectedModel.id,
        prompt,
        options: {
          aspectRatio,
          style: stylePreset,
          ...(activeMeta.modality === 'video' ? { duration } : {}),
          ...(referenceName ? { referenceFile: referenceName } : {}),
        },
      });
      const enriched: GenerationResult = {
        ...res.result,
        previewAssetUrl:
          activeMeta.modality === 'video' ? PREVIEW_VIDEO_ASSET : PREVIEW_IMAGE_ASSET,
      };
      setResults((prev) => [enriched, ...prev]);
      onAccountUpdate(res.account);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  const needsReference = subMode === 'image-to-image' || subMode === 'image-to-video';

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-hairline pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Create studio
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted">
            Expand creative briefs with live Gemini direction, then route image and video jobs through the adapter registry. Media renders stay in simulated preview until external provider keys are tested.
          </p>
        </div>
        <div
          role="tablist"
          aria-label="Creation mode"
          className="flex flex-wrap items-center gap-1 rounded-lg border border-hairline bg-surface p-1 shrink-0"
        >
          {SUB_MODES.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={subMode === tab.id}
              onClick={() => handleSubModeChange(tab.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                subMode === tab.id
                  ? 'bg-elevated text-ink'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Left: Controls */}
        <form onSubmit={handleGenerate} className="space-y-5 lg:col-span-5">
          <div>
            <div className="flex items-center justify-between mb-2">
              <label htmlFor="create-prompt" className="text-sm font-medium text-ink">
                Creative prompt
              </label>
              <button
                type="button"
                onClick={handleExpand}
                disabled={expanding}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:text-accent-hover transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                {expanding ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wand2 className="h-3.5 w-3.5" />
                )}
                <span>Expand with Gemini</span>
                <span className="font-mono text-[11px] text-muted">(1 cr)</span>
              </button>
            </div>
            <textarea
              id="create-prompt"
              rows={5}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe subject, light, lens, motion, and atmosphere..."
              className="w-full rounded-lg border border-hairline bg-surface px-3.5 py-3 text-sm leading-relaxed text-ink placeholder:text-subtle focus:border-accent focus:outline-none"
            />
            {expansionNotes.length > 0 && (
              <div className="mt-3 rounded-lg border border-hairline bg-surface p-3 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-ink">Prompt direction added</span>
                  {expansionMode && <ModeTextTag mode={expansionMode} />}
                </div>
                {expansionNotes.map((note, idx) => (
                  <p key={idx} className="text-xs text-muted">
                    {note}
                  </p>
                ))}
                {expansionNotice && (
                  <p className="text-[11px] text-amber-300/90 pt-1">{expansionNotice}</p>
                )}
              </div>
            )}
          </div>

          {needsReference && (
            <div>
              <label htmlFor="create-ref-upload" className="block text-sm font-medium text-ink mb-2">
                Reference frame
              </label>
              <label
                htmlFor="create-ref-upload"
                className="flex cursor-pointer items-center justify-between rounded-lg border border-dashed border-hairline bg-surface px-4 py-3 text-xs text-muted hover:border-accent/60 transition-colors"
              >
                <span className="flex items-center gap-2 truncate">
                  <Upload className="h-4 w-4 shrink-0 text-accent" />
                  <span className="truncate">
                    {referenceName || 'Attach PNG, JPG, or WebP keyframe (optional in preview)'}
                  </span>
                </span>
                <span className="font-mono text-[11px] text-subtle shrink-0 ml-2">Browse</span>
              </label>
              <input
                id="create-ref-upload"
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => setReferenceName(e.target.files?.[0]?.name || '')}
              />
            </div>
          )}

          <div>
            <label htmlFor="create-model" className="flex items-center justify-between text-xs font-medium text-muted mb-1.5">
              <span>Model adapter</span>
              <span className="font-mono tabular-nums text-subtle">{selectedModel.creditCost} cr / render</span>
            </label>
            <select
              id="create-model"
              value={selectedModel.id}
              onChange={(e) => setSelectedModelId(e.target.value)}
              className="w-full rounded-lg border border-hairline bg-surface px-3 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
            >
              {availableModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} — {m.provider} ({m.creditCost} cr)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="create-style" className="block text-xs font-medium text-muted mb-1.5">
                Visual treatment
              </label>
              <select
                id="create-style"
                value={stylePreset}
                onChange={(e) => setStylePreset(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-surface px-3 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
              >
                <option>Editorial medium-format</option>
                <option>Anamorphic cinema</option>
                <option>Architectural monochrome</option>
                <option>Studio commercial product</option>
                <option>Documentary natural light</option>
              </select>
            </div>
            <div>
              <label htmlFor="create-aspect" className="block text-xs font-medium text-muted mb-1.5">
                Aspect ratio
              </label>
              <select
                id="create-aspect"
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-surface px-3 py-2.5 text-sm font-mono tabular-nums text-ink focus:border-accent focus:outline-none"
              >
                <option value="16:9">16:9</option>
                <option value="4:3">4:3</option>
                <option value="1:1">1:1</option>
                <option value="3:4">3:4</option>
                <option value="9:16">9:16</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {activeMeta.modality === 'video' ? (
              <div>
                <label htmlFor="create-duration" className="block text-xs font-medium text-muted mb-1.5">
                  Duration
                </label>
                <select
                  id="create-duration"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  className="w-full rounded-lg border border-hairline bg-surface px-3 py-2.5 text-sm font-mono tabular-nums text-ink focus:border-accent focus:outline-none"
                >
                  <option value="00:04">4 seconds</option>
                  <option value="00:08">8 seconds</option>
                  <option value="00:12">12 seconds</option>
                </select>
              </div>
            ) : null}
            <div className={activeMeta.modality === 'video' ? 'flex flex-col justify-end' : 'sm:col-span-2'}>
              <button
                type="button"
                onClick={onNavigateModels}
                className="h-[42px] w-full rounded-lg border border-hairline bg-surface px-3 text-xs font-medium text-muted hover:text-ink hover:border-subtle transition-colors whitespace-nowrap"
              >
                Compare {availableModels.length} {activeMeta.modality} adapters in Model Hub
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-hairline pt-4">
            <MetaRow
              items={[
                selectedModel.provider,
                `${selectedModel.creditCost} credits`,
                selectedModel.mode === 'demo-fallback' ? 'Demo fallback' : 'Live route',
              ]}
            />
            <span className="font-mono text-[11px] text-subtle">
              Env: {selectedModel.endpointEnvKey}
            </span>
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={generating}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-[#0a0c10] hover:bg-accent-hover transition-colors disabled:opacity-60"
          >
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Generating preview...</span>
              </>
            ) : (
              <>
                <span>Generate preview</span>
                <span className="font-mono text-xs opacity-80">({selectedModel.creditCost} cr)</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>

          <p className="text-xs text-subtle">
            Available balance:{' '}
            <span className="font-mono tabular-nums text-muted">
              {account.freeDailyCredits + account.premiumDailyCredits + account.bonusCredits} credits
            </span>
            . Deducted server-side with automatic refund on failure.
          </p>
        </form>

        {/* Right: Preview Canvas & Recent Generations */}
        <div className="space-y-6 lg:col-span-7">
          <div className="overflow-hidden rounded-lg border border-hairline bg-surface">
            <div className="relative aspect-video w-full bg-[#0d1016]">
              <SafeStudioImage
                src={
                  results[0]?.previewAssetUrl ||
                  (activeMeta.modality === 'video' ? PREVIEW_VIDEO_ASSET : PREVIEW_IMAGE_ASSET)
                }
                alt={results[0]?.prompt || 'ENDERRA studio preview frame'}
                fallbackTitle={activeMeta.modality === 'video' ? 'Video Shot Preview' : 'Image Frame Preview'}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <ModeTextTag mode="demo-fallback" />
                  <MetaRow
                    items={[
                      results[0]?.modelName || selectedModel.name,
                      results[0]?.dimensionsLabel || aspectRatio,
                      results[0]?.durationLabel,
                    ]}
                  />
                </div>
                <p className="mt-2 line-clamp-2 text-sm text-ink">
                  {results[0]?.prompt ||
                    'Sample studio composition loaded. Click Generate preview to route through the adapter and record a server ledger entry.'}
                </p>
              </div>
            </div>
          </div>

          {results.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-medium text-ink">Session renders</h2>
              <div className="divide-y divide-hairline rounded-lg border border-hairline bg-surface">
                {results.slice(0, 6).map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-4 px-4 py-3">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-ink">{item.prompt}</div>
                      <MetaRow items={[item.modelName, item.subMode, item.dimensionsLabel, item.durationLabel]} />
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <ModeTextTag mode={item.mode} />
                      <CostLabel cost={item.creditsCharged} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
