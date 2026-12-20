import React, { useMemo, useState } from 'react';
import { ArrowRight, Loader2, ShieldCheck, Upload } from 'lucide-react';
import { MODEL_REGISTRY } from '../shared/modelRegistry';
import type { AccountState, GenerationResult } from '../shared/types';
import { runStudioGeneration } from '../lib/api';
import { MetaRow, ModeTextTag, StudioAudioPlayer } from './StudioPrimitives';

type VoiceMode = 'voice-clone' | 'vocal-translate';

const TARGET_LANGUAGES = [
  'Spanish (Latin America)',
  'French',
  'German',
  'Japanese',
  'Portuguese (Brazil)',
  'Korean',
  'Hindi',
  'Arabic',
  'Mandarin Chinese',
];

export function VoiceWorkspace({
  account,
  onAccountUpdate,
}: {
  account: AccountState;
  onAccountUpdate: (next: AccountState) => void;
}) {
  const [voiceMode, setVoiceMode] = useState<VoiceMode>('voice-clone');
  const models = useMemo(
    () => MODEL_REGISTRY.filter((m) => m.modality === voiceMode),
    [voiceMode]
  );
  const [selectedModelId, setSelectedModelId] = useState('eleven-voice-clone-pro');
  const [sampleFileName, setSampleFileName] = useState('');
  const [script, setScript] = useState(
    'Welcome to ENDERRA Studio. Every generated clip carries transparent model provenance and creator-verified consent.'
  );
  const [targetLanguage, setTargetLanguage] = useState(TARGET_LANGUAGES[0]);
  const [preserveTimbre, setPreserveTimbre] = useState(true);
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [watermarkEnabled, setWatermarkEnabled] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outputs, setOutputs] = useState<GenerationResult[]>([]);

  const selectedModel = models.find((m) => m.id === selectedModelId) || models[0];

  const handleModeSwitch = (next: VoiceMode) => {
    setVoiceMode(next);
    const first = MODEL_REGISTRY.find((m) => m.modality === next);
    if (first) setSelectedModelId(first.id);
    setError(null);
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consentConfirmed) {
      setError('You must confirm speaker consent before generating a cloned voice or dub.');
      return;
    }
    if (script.trim().length < 4) {
      setError('Enter the narration script or translation context first.');
      return;
    }

    setGenerating(true);
    setError(null);
    try {
      const res = await runStudioGeneration({
        workspace: 'voice',
        subMode: voiceMode,
        modelId: selectedModel.id,
        prompt: script,
        consentConfirmed,
        watermarkEnabled,
        options: {
          referenceMedia: sampleFileName || 'Sample studio voice profile',
          ...(voiceMode === 'vocal-translate'
            ? { targetLanguage, preserveTimbre: preserveTimbre ? 'Yes' : 'No' }
            : {}),
        },
      });
      setOutputs((prev) => [res.result, ...prev]);
      onAccountUpdate(res.account);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate voice preview.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-hairline pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Voice & dubbing
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted">
            Clone verified speaker profiles from uploaded audio or video, or translate vocals while keeping delivery cadence intact. Explicit consent is enforced both client-side and server-side.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Voice workflow"
          className="flex items-center gap-1 rounded-lg border border-hairline bg-surface p-1 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={voiceMode === 'voice-clone'}
            onClick={() => handleModeSwitch('voice-clone')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              voiceMode === 'voice-clone' ? 'bg-elevated text-ink' : 'text-muted hover:text-ink'
            }`}
          >
            Voice clone
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={voiceMode === 'vocal-translate'}
            onClick={() => handleModeSwitch('vocal-translate')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              voiceMode === 'vocal-translate' ? 'bg-elevated text-ink' : 'text-muted hover:text-ink'
            }`}
          >
            Vocal translate / dub
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        <form onSubmit={handleGenerate} className="space-y-5 lg:col-span-6">
          <div>
            <label htmlFor="voice-sample-upload" className="block text-sm font-medium text-ink mb-2">
              Source audio or video sample
            </label>
            <label
              htmlFor="voice-sample-upload"
              className="flex cursor-pointer items-center justify-between rounded-lg border border-dashed border-hairline bg-surface px-4 py-4 text-xs text-muted hover:border-accent/60 transition-colors"
            >
              <span className="flex items-center gap-2.5 truncate">
                <Upload className="h-4 w-4 text-accent shrink-0" />
                <span className="truncate">
                  {sampleFileName || 'Upload WAV, MP3, M4A, or MP4 speaker sample (30–90s ideal)'}
                </span>
              </span>
              <span className="font-mono text-[11px] text-subtle shrink-0 ml-2">Select file</span>
            </label>
            <input
              id="voice-sample-upload"
              type="file"
              accept="audio/*,video/*"
              className="sr-only"
              onChange={(e) => setSampleFileName(e.target.files?.[0]?.name || '')}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="voice-model" className="block text-xs font-medium text-muted mb-1.5">
                Voice adapter
              </label>
              <select
                id="voice-model"
                value={selectedModel.id}
                onChange={(e) => setSelectedModelId(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-surface px-3 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
              >
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.creditCost} cr)
                  </option>
                ))}
              </select>
            </div>
            {voiceMode === 'vocal-translate' && (
              <div>
                <label htmlFor="voice-language" className="block text-xs font-medium text-muted mb-1.5">
                  Target language
                </label>
                <select
                  id="voice-language"
                  value={targetLanguage}
                  onChange={(e) => setTargetLanguage(e.target.value)}
                  className="w-full rounded-lg border border-hairline bg-surface px-3 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  {TARGET_LANGUAGES.map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="voice-script" className="block text-sm font-medium text-ink mb-2">
              {voiceMode === 'vocal-translate' ? 'Transcript / dubbing notes' : 'Script to synthesize'}
            </label>
            <textarea
              id="voice-script"
              rows={4}
              value={script}
              onChange={(e) => setScript(e.target.value)}
              className="w-full rounded-lg border border-hairline bg-surface px-3.5 py-3 text-sm leading-relaxed text-ink focus:border-accent focus:outline-none"
            />
          </div>

          {/* Mandatory Safety Guardrails */}
          <div className="space-y-3 rounded-lg border border-hairline bg-surface p-4">
            <div className="flex items-center gap-2 text-sm font-medium text-ink">
              <ShieldCheck className="h-4 w-4 text-accent" />
              <span>Voice safety & consent guardrails</span>
            </div>

            <label className="flex items-start gap-3 cursor-pointer text-xs leading-relaxed text-muted">
              <input
                type="checkbox"
                checked={consentConfirmed}
                onChange={(e) => {
                  setConsentConfirmed(e.target.checked);
                  if (e.target.checked) setError(null);
                }}
                className="mt-0.5 h-4 w-4 rounded border-hairline bg-canvas accent-[#d8a24a]"
              />
              <span>
                <strong className="font-medium text-ink">Mandatory consent:</strong> I confirm this is my own voice or I have documented written permission from the speaker to clone or translate this audio.
              </span>
            </label>

            <label className="flex items-start gap-3 cursor-pointer text-xs leading-relaxed text-muted">
              <input
                type="checkbox"
                checked={watermarkEnabled}
                onChange={(e) => setWatermarkEnabled(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-hairline bg-canvas accent-[#d8a24a]"
              />
              <span>
                Apply synthetic audio watermark & disclosure metadata to exported outputs.
              </span>
            </label>

            {voiceMode === 'vocal-translate' && (
              <label className="flex items-start gap-3 cursor-pointer text-xs leading-relaxed text-muted">
                <input
                  type="checkbox"
                  checked={preserveTimbre}
                  onChange={(e) => setPreserveTimbre(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-hairline bg-canvas accent-[#d8a24a]"
                />
                <span>
                  Preserve original speaker timbre and pause rhythm during translation.
                </span>
              </label>
            )}
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={generating || !consentConfirmed}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-[#0a0c10] hover:bg-accent-hover transition-colors disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Generating preview...</span>
              </>
            ) : (
              <>
                <span>
                  {voiceMode === 'vocal-translate'
                    ? 'Generate dubbed preview'
                    : 'Generate voice preview'}
                </span>
                <span className="font-mono text-xs opacity-80">({selectedModel.creditCost} cr)</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>

          {!consentConfirmed && (
            <p className="text-xs text-amber-300/90">
              Check the speaker consent box above to unlock generation.
            </p>
          )}
        </form>

        <div className="space-y-6 lg:col-span-6">
          <div className="rounded-lg border border-hairline bg-surface p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-ink">Audio output monitor</h2>
              <ModeTextTag mode="demo-fallback" />
            </div>

            <StudioAudioPlayer
              title={
                outputs[0]
                  ? `${outputs[0].modelName} (${outputs[0].subMode})`
                  : 'Reference voice preview slot'
              }
              subtitle={
                outputs[0]?.metadata?.targetLanguage
                  ? `Dubbed to ${outputs[0].metadata.targetLanguage}`
                  : sampleFileName || 'No source clip uploaded yet'
              }
              durationLabel={outputs[0]?.durationLabel || '00:24'}
              watermarkLabel={
                outputs[0]?.disclosureLabel ||
                (watermarkEnabled ? 'Watermark disclosure enabled' : 'Disclosure disabled')
              }
            />

            <MetaRow
              items={[
                `${account.freeDailyCredits + account.premiumDailyCredits + account.bonusCredits} cr available`,
                selectedModel.provider,
                `Env: ${selectedModel.endpointEnvKey}`,
              ]}
            />
          </div>

          {outputs.length > 0 && (
            <div className="rounded-lg border border-hairline bg-surface divide-y divide-hairline">
              {outputs.slice(0, 5).map((item) => (
                <div key={item.id} className="px-4 py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-ink">{item.prompt}</p>
                    <MetaRow
                      items={[
                        item.subMode,
                        item.watermarkApplied ? 'Watermarked' : 'Unmarked',
                        item.metadata?.targetLanguage,
                      ]}
                    />
                  </div>
                  <span className="font-mono text-xs tabular-nums text-muted shrink-0">
                    -{item.creditsCharged} cr
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
