import React, { useMemo, useState } from 'react';
import { ArrowRight, Loader2, Wand2 } from 'lucide-react';
import { MODEL_REGISTRY } from '../shared/modelRegistry';
import type { AccountState, GenerationResult } from '../shared/types';
import { expandPrompt, runStudioGeneration } from '../lib/api';
import { MetaRow, ModeTextTag, SafeStudioImage, StudioAudioPlayer } from './StudioPrimitives';

const COVER_ASSET = '/src/assets/images/enderra_music_cover_preview_1797759991833.jpg';
const STRUCTURE_TAGS = ['[Intro]', '[Verse 1]', '[Pre-Chorus]', '[Chorus]', '[Verse 2]', '[Bridge]', '[Outro]'];
const STEM_OPTIONS = ['Lead Vocal', 'Harmonies', 'Drums', 'Bass', 'Keys & Synth', 'Ambient FX'];

export function MusicWorkspace({
  account,
  onAccountUpdate,
}: {
  account: AccountState;
  onAccountUpdate: (next: AccountState) => void;
}) {
  const songModels = useMemo(() => MODEL_REGISTRY.filter((m) => m.modality === 'song'), []);
  const [selectedModelId, setSelectedModelId] = useState(songModels[0]?.id || 'lyria-4-full');
  const [title, setTitle] = useState('Midnight Glass (Studio Draft)');
  const [genre, setGenre] = useState('Neo-Soul / Downtempo');
  const [mood, setMood] = useState('Warm, nocturnal, restrained');
  const [bpm, setBpm] = useState(92);
  const [vocalStyle, setVocalStyle] = useState('Intimate alto, minimal vibrato');
  const [selectedStems, setSelectedStems] = useState<string[]>(['Lead Vocal', 'Drums', 'Keys & Synth']);
  const [lyrics, setLyrics] = useState(
    `[Intro]\n(Warm Rhodes chord swell, subtle vinyl hiss)\n\n[Verse 1]\nCity lights settle on wet concrete\nQuiet rhythm moving underneath\nWe keep the windows tilted to the rain\nLetting every static thought dissolve\n\n[Chorus]\nHold the moment in amber light\nStay suspended past midnight`
  );
  const [expanding, setExpanding] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandMode, setExpandMode] = useState<'live' | 'demo-fallback' | null>(null);
  const [generatedTracks, setGeneratedTracks] = useState<GenerationResult[]>([]);

  const selectedModel = songModels.find((m) => m.id === selectedModelId) || songModels[0];

  const insertTag = (tag: string) => {
    setLyrics((prev) => `${prev.trimEnd()}\n\n${tag}\n`);
  };

  const toggleStem = (stem: string) => {
    setSelectedStems((prev) =>
      prev.includes(stem) ? prev.filter((s) => s !== stem) : [...prev, stem]
    );
  };

  const handleRefineArrangement = async () => {
    setExpanding(true);
    setError(null);
    try {
      const res = await expandPrompt({
        prompt: `${title} — Genre: ${genre}, Mood: ${mood}, BPM: ${bpm}, Vocal: ${vocalStyle}. Lyrics excerpt: ${lyrics.slice(0, 320)}`,
        target: 'music',
        style: genre,
      });
      setLyrics((prev) => `${prev.trim()}\n\n[Production Notes]\n${res.expandedPrompt}`);
      setExpandMode(res.mode);
      onAccountUpdate(res.account);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to expand song brief.');
    } finally {
      setExpanding(false);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lyrics.trim().length < 8) {
      setError('Add lyrics or arrangement cues before generating.');
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const res = await runStudioGeneration({
        workspace: 'music',
        subMode: 'song-studio',
        modelId: selectedModel.id,
        prompt: `${title} (${genre}, ${bpm} BPM, ${mood})`,
        options: {
          genre,
          bpm: `${bpm} BPM`,
          mood,
          vocalStyle,
          stems: selectedStems.join(', ') || 'Full Mix',
          duration: selectedModel.id === 'lyria-3-clip' ? '00:30' : '02:48',
        },
      });
      setGeneratedTracks((prev) => [res.result, ...prev]);
      onAccountUpdate(res.account);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Song generation failed.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-hairline pb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          Music & vocals studio
        </h1>
        <p className="mt-1.5 max-w-2xl text-sm text-muted">
          Structure songs with lyric tags, tempo, vocal character, and stem separation options. Audio synthesis runs in simulated preview until Lyria, Suno, or Udio keys are activated.
        </p>
      </div>

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        <form onSubmit={handleGenerate} className="space-y-5 lg:col-span-7">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="song-title" className="block text-xs font-medium text-muted mb-1.5">
                Track title
              </label>
              <input
                id="song-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-surface px-3 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="song-model" className="block text-xs font-medium text-muted mb-1.5">
                Song model adapter
              </label>
              <select
                id="song-model"
                value={selectedModel.id}
                onChange={(e) => setSelectedModelId(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-surface px-3 py-2.5 text-sm text-ink focus:border-accent focus:outline-none"
              >
                {songModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.creditCost} cr)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="song-genre" className="block text-xs font-medium text-muted mb-1.5">
                Genre
              </label>
              <input
                id="song-genre"
                type="text"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="song-mood" className="block text-xs font-medium text-muted mb-1.5">
                Mood
              </label>
              <input
                id="song-mood"
                type="text"
                value={mood}
                onChange={(e) => setMood(e.target.value)}
                className="w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="song-bpm" className="flex items-center justify-between text-xs font-medium text-muted mb-1.5">
                <span>Tempo</span>
                <span className="font-mono tabular-nums text-ink">{bpm} BPM</span>
              </label>
              <input
                id="song-bpm"
                type="range"
                min={60}
                max={175}
                value={bpm}
                onChange={(e) => setBpm(Number(e.target.value))}
                className="mt-2 w-full accent-[#d8a24a]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="song-vocal" className="block text-xs font-medium text-muted mb-1.5">
              Vocal style & delivery
            </label>
            <input
              id="song-vocal"
              type="text"
              value={vocalStyle}
              onChange={(e) => setVocalStyle(e.target.value)}
              className="w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="song-lyrics" className="text-sm font-medium text-ink">
                Lyrics & structure tags
              </label>
              <div className="flex items-center gap-3">
                {expandMode && <ModeTextTag mode={expandMode} />}
                <button
                  type="button"
                  onClick={handleRefineArrangement}
                  disabled={expanding}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:text-accent-hover disabled:opacity-60 whitespace-nowrap"
                >
                  {expanding ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" />
                  )}
                  <span>Add arrangement direction (1 cr)</span>
                </button>
              </div>
            </div>

            <div className="mb-2 flex flex-wrap gap-1.5">
              {STRUCTURE_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => insertTag(tag)}
                  className="rounded border border-hairline bg-surface px-2.5 py-1 font-mono text-[11px] text-muted hover:border-subtle hover:text-ink transition-colors whitespace-nowrap"
                >
                  {tag}
                </button>
              ))}
            </div>

            <textarea
              id="song-lyrics"
              rows={8}
              value={lyrics}
              onChange={(e) => setLyrics(e.target.value)}
              className="w-full rounded-lg border border-hairline bg-surface px-3.5 py-3 font-mono text-xs leading-relaxed text-ink focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-muted mb-2">
              Stem export & personalization
            </span>
            <div className="flex flex-wrap gap-2">
              {STEM_OPTIONS.map((stem) => {
                const active = selectedStems.includes(stem);
                return (
                  <button
                    key={stem}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleStem(stem)}
                    className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'border-accent bg-accent/15 text-accent'
                        : 'border-hairline bg-surface text-muted hover:text-ink'
                    }`}
                  >
                    {stem}
                  </button>
                );
              })}
            </div>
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
                <span>Rendering song preview...</span>
              </>
            ) : (
              <>
                <span>Generate song preview</span>
                <span className="font-mono text-xs opacity-80">({selectedModel.creditCost} cr)</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        <div className="space-y-6 lg:col-span-5">
          <div className="overflow-hidden rounded-lg border border-hairline bg-surface p-5 space-y-5">
            <div className="flex items-start gap-4">
              <SafeStudioImage
                src={COVER_ASSET}
                alt="ENDERRA music cover artwork"
                fallbackTitle="Track Cover"
                className="h-24 w-24 shrink-0 rounded-md object-cover border border-hairline"
              />
              <div className="min-w-0">
                <ModeTextTag mode="demo-fallback" />
                <h2 className="mt-1 truncate text-lg font-semibold text-ink">
                  {generatedTracks[0]?.prompt.split(' (')[0] || title}
                </h2>
                <MetaRow items={[genre, `${bpm} BPM`, `${selectedStems.length} stems`]} />
              </div>
            </div>

            <StudioAudioPlayer
              title={generatedTracks[0]?.prompt.split(' (')[0] || title}
              subtitle={`${selectedModel.name} · ${vocalStyle}`}
              durationLabel={generatedTracks[0]?.durationLabel || '02:48'}
            />
          </div>

          <div className="rounded-lg border border-hairline bg-surface p-5 space-y-3">
            <h3 className="text-sm font-medium text-ink">Session balance & routing</h3>
            <MetaRow
              items={[
                `${account.freeDailyCredits + account.premiumDailyCredits + account.bonusCredits} cr available`,
                selectedModel.provider,
                `Env: ${selectedModel.endpointEnvKey}`,
              ]}
            />
            {generatedTracks.length > 0 && (
              <div className="divide-y divide-hairline pt-2">
                {generatedTracks.slice(0, 4).map((track) => (
                  <div key={track.id} className="flex items-center justify-between py-2.5 text-xs">
                    <span className="truncate pr-3 text-ink">{track.prompt}</span>
                    <span className="font-mono tabular-nums text-muted shrink-0">
                      -{track.creditsCharged} cr
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
