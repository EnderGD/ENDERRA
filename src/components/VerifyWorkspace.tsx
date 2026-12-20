import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileAudio,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import type { AccountState, VerificationReport, VerifyInputKind } from '../shared/types';
import { runVerification } from '../lib/api';
import { MetaRow, ModeTextTag, SafeStudioImage } from './StudioPrimitives';

const WATCH_SAMPLE_IMAGE = '/src/assets/images/enderra_verify_sample_preview_1797759991517.jpg';

const SAMPLE_AI_TEXT =
  'In conclusion, it is important to note that navigating the complexities of modern digital media requires a holistic approach. Furthermore, as this ever-evolving landscape continues to transform, stakeholders must seamlessly harness the potential of cutting-edge tools. Moreover, this multifaceted challenge underscores the crucial role of verification frameworks—serving as a testament to our collective commitment to trust and transparency.';

const SAMPLE_HUMAN_TEXT =
  'Bought a battered 1988 Nikkor 50mm f/1.4 at a flea market outside Antwerp for forty euros. The focus ring sticks slightly below ten degrees Celsius, probably dried grease on the helicoid, and there is a faint hairline scratch near the rear element. Still, wide open at dusk, streetlights bloom into this messy amber halo I have never managed to replicate with newer glass.';

const PASS_DESCRIPTIONS = [
  'Pass 1 — Metadata, container headers & statistical baseline',
  'Pass 2 — Surface, texture, lexical & acoustic artifact audit',
  'Pass 3 — Structural, physics, cadence & coherence review',
  'Pass 4 — Adversarial human-origin & false-positive check',
  'Pass 5 — Cross-pass consensus synthesis',
];

const VERIFIER_COSTS: Record<VerifyInputKind, number> = {
  text: 2,
  image: 3,
  video: 5,
  audio: 4,
};

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function riskColorClass(score: number): string {
  if (score >= 70) return 'text-red-400';
  if (score >= 42) return 'text-amber-300';
  return 'text-emerald-400';
}

function riskBarColor(score: number): string {
  if (score >= 70) return 'bg-red-500';
  if (score >= 42) return 'bg-amber-400';
  return 'bg-emerald-500';
}

export function VerifyWorkspace({
  account,
  onAccountUpdate,
}: {
  account: AccountState;
  onAccountUpdate: (next: AccountState) => void;
}) {
  const [inputKind, setInputKind] = useState<VerifyInputKind>('text');
  const [text, setText] = useState(SAMPLE_AI_TEXT);
  const [url, setUrl] = useState('');
  const [fileName, setFileName] = useState('');
  const [mimeType, setMimeType] = useState('');
  const [base64Data, setBase64Data] = useState('');
  const [previewObjectUrl, setPreviewObjectUrl] = useState('');
  const [running, setRunning] = useState(false);
  const [activePassHint, setActivePassHint] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<VerificationReport | null>(null);
  const [history, setHistory] = useState<VerificationReport[]>([]);

  const handleKindChange = (kind: VerifyInputKind) => {
    setInputKind(kind);
    setError(null);
    setFileName('');
    setMimeType('');
    setBase64Data('');
    setPreviewObjectUrl('');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setError('Keep uploaded files under 10 MB for browser-to-server multi-pass inspection.');
      return;
    }
    try {
      const b64 = await readFileAsBase64(file);
      setFileName(file.name);
      setMimeType(file.type || (inputKind === 'image' ? 'image/jpeg' : inputKind === 'video' ? 'video/mp4' : 'audio/mpeg'));
      setBase64Data(b64);
      if (inputKind === 'image') {
        setPreviewObjectUrl(URL.createObjectURL(file));
      } else {
        setPreviewObjectUrl('');
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read file.');
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setRunning(true);
    setActivePassHint(1);
    const ticker = window.setInterval(() => {
      setActivePassHint((prev) => (prev < 5 ? prev + 1 : 5));
    }, 850);

    try {
      const res = await runVerification({
        inputKind,
        text: text.trim() || undefined,
        url: url.trim() || undefined,
        fileName: fileName || undefined,
        mimeType: mimeType || undefined,
        base64Data: base64Data || undefined,
      });
      setReport(res.report);
      setHistory((prev) => [res.report, ...prev.slice(0, 5)]);
      onAccountUpdate(res.account);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      window.clearInterval(ticker);
      setActivePassHint(0);
      setRunning(false);
    }
  };

  const kindTabs: Array<{ id: VerifyInputKind; label: string; icon: React.ReactNode }> = [
    { id: 'text', label: 'Text', icon: <FileText className="h-3.5 w-3.5" /> },
    { id: 'image', label: 'Image', icon: <ImageIcon className="h-3.5 w-3.5" /> },
    { id: 'video', label: 'Video', icon: <Film className="h-3.5 w-3.5" /> },
    { id: 'audio', label: 'Audio', icon: <FileAudio className="h-3.5 w-3.5" /> },
  ];

  const acceptMap: Record<VerifyInputKind, string> = {
    text: '.txt,.md,.csv',
    image: 'image/*',
    video: 'video/*',
    audio: 'audio/*',
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-hairline pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Multi-pass AI verifier
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-muted">
            Inspects every submission through 5 independent analytical reads: metadata & statistical baseline, surface artifacts, structural coherence, adversarial false-positive check, and consensus synthesis.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Verification target modality"
          className="grid grid-cols-4 items-center gap-1 rounded-lg border border-hairline bg-surface p-1 shrink-0 sm:flex"
        >
          {kindTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={inputKind === t.id}
              onClick={() => handleKindChange(t.id)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap sm:px-3 ${
                inputKind === t.id ? 'bg-elevated text-ink' : 'text-muted hover:text-ink'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12">
        {/* Left: Input Form */}
        <form onSubmit={handleVerify} className="space-y-5 lg:col-span-5">
          {inputKind === 'text' ? (
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="verify-text" className="text-sm font-medium text-ink">
                  Paste text to analyze
                </label>
                <div className="flex items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => setText(SAMPLE_AI_TEXT)}
                    className="text-accent hover:text-accent-hover transition-colors whitespace-nowrap"
                  >
                    Load AI sample
                  </button>
                  <button
                    type="button"
                    onClick={() => setText(SAMPLE_HUMAN_TEXT)}
                    className="text-muted hover:text-ink transition-colors whitespace-nowrap"
                  >
                    Load human sample
                  </button>
                </div>
              </div>
              <textarea
                id="verify-text"
                rows={8}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Paste an article, essay, email, lyrics, or caption (at least 25 characters)..."
                className="w-full rounded-lg border border-hairline bg-surface px-3.5 py-3 text-sm leading-relaxed text-ink placeholder:text-subtle focus:border-accent focus:outline-none"
              />
              <div className="mt-1.5 flex items-center justify-between text-xs text-subtle">
                <span className="tabular-nums">
                  {text.trim() ? text.trim().split(/\s+/).length : 0} words
                </span>
                <span>Longer passages improve confidence band</span>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label htmlFor="verify-file" className="block text-sm font-medium text-ink mb-2">
                  Upload {inputKind} file for deep binary & multimodal scan
                </label>
                <label
                  htmlFor="verify-file"
                  className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-hairline bg-surface px-4 py-7 text-center hover:border-accent/60 transition-colors"
                >
                  <Upload className="h-5 w-5 text-accent mb-2" />
                  <span className="text-sm font-medium text-ink">
                    {fileName || `Choose ${inputKind} file`}
                  </span>
                  <span className="mt-1 text-xs text-subtle">
                    Up to 10 MB · scans container headers, EXIF/C2PA markers & visual/audio passes
                  </span>
                </label>
                <input
                  id="verify-file"
                  type="file"
                  accept={acceptMap[inputKind]}
                  className="sr-only"
                  onChange={handleFileChange}
                />
              </div>

              {inputKind === 'image' && (
                <div className="overflow-hidden rounded-lg border border-hairline bg-surface">
                  <SafeStudioImage
                    src={previewObjectUrl || WATCH_SAMPLE_IMAGE}
                    alt={fileName || 'Sample macro photograph for inspection'}
                    fallbackTitle="Inspection Frame"
                    className="h-44 w-full object-cover"
                  />
                  {!fileName && (
                    <div className="px-3.5 py-2 text-xs text-muted border-t border-hairline">
                      Reference preview frame shown — upload your own image above to inspect its binary bytes & EXIF headers.
                    </div>
                  )}
                </div>
              )}

              <div>
                <label htmlFor="verify-context" className="block text-xs font-medium text-muted mb-1.5">
                  Optional context or transcript
                </label>
                <textarea
                  id="verify-context"
                  rows={3}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Optional lyrics, caption, or provenance notes to cross-check..."
                  className="w-full rounded-lg border border-hairline bg-surface px-3 py-2 text-sm text-ink placeholder:text-subtle focus:border-accent focus:outline-none"
                />
              </div>
            </div>
          )}

          <div>
            <label htmlFor="verify-url" className="block text-xs font-medium text-muted mb-1.5">
              Source URL (optional origin & domain check)
            </label>
            <input
              id="verify-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com/media-or-article"
              className="w-full rounded-lg border border-hairline bg-surface px-3.5 py-2.5 text-sm text-ink placeholder:text-subtle focus:border-accent focus:outline-none"
            />
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={running}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-5 py-3 text-sm font-semibold text-[#0a0c10] hover:bg-accent-hover transition-colors disabled:opacity-60"
          >
            {running ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Running 5-pass verification...</span>
              </>
            ) : (
              <>
                <span>Run 5-pass verification</span>
                <span className="font-mono text-xs opacity-80">({VERIFIER_COSTS[inputKind]} cr)</span>
              </>
            )}
          </button>

          {running && (
            <div className="rounded-lg border border-hairline bg-surface p-4 space-y-2">
              {PASS_DESCRIPTIONS.map((desc, idx) => {
                const step = idx + 1;
                const active = activePassHint === step;
                const done = activePassHint > step;
                return (
                  <div
                    key={step}
                    className={`text-xs flex items-center justify-between gap-3 ${
                      active ? 'text-accent font-medium' : done ? 'text-emerald-400' : 'text-subtle'
                    }`}
                  >
                    <span>{desc}</span>
                    <span className="font-mono text-[11px] shrink-0">
                      {done ? 'Done' : active ? 'Analyzing' : 'Queued'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <p className="text-xs leading-relaxed text-subtle">
            Balance: <span className="font-mono tabular-nums text-muted">{account.freeDailyCredits + account.premiumDailyCredits + account.bonusCredits} cr</span>. Text & multimodal verification use live Gemini multi-pass calls when <span className="font-mono">GEMINI_API_KEY</span> is available on the server, falling back cleanly if rate-limited.
          </p>
        </form>

        {/* Right: Structured Forensic Report */}
        <div className="space-y-6 lg:col-span-7">
          {!report ? (
            <div className="rounded-lg border border-hairline bg-surface p-8 space-y-4">
              <div className="flex items-center gap-2 text-ink">
                <ShieldAlert className="h-5 w-5 text-accent" />
                <h2 className="text-lg font-semibold">Ready for multi-pass inspection</h2>
              </div>
              <p className="text-sm leading-relaxed text-muted max-w-xl">
                Submit pasted text, a media file, or a source URL to generate a full 5-pass forensic report covering metadata/EXIF/C2PA checks, stylometric or visual artifact signals, adversarial false-positive calibration, and consensus risk scoring.
              </p>
              <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
                {PASS_DESCRIPTIONS.slice(0, 4).map((p) => (
                  <div key={p} className="rounded-md border border-hairline bg-elevated px-3.5 py-2.5 text-xs text-muted">
                    {p}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Summary Header */}
              <div className="rounded-lg border border-hairline bg-surface p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-3">
                      <ModeTextTag mode={report.mode} />
                      <MetaRow
                        items={[
                          report.inputKind.toUpperCase(),
                          `${report.passesCompleted} passes completed`,
                          `Confidence: ${report.confidenceBand}`,
                        ]}
                      />
                    </div>
                    <h2 className="mt-2 text-xl font-semibold text-ink">{report.verdictLabel}</h2>
                    <p className="mt-1 text-xs text-muted">{report.sourceLabel}</p>
                  </div>
                  <div className="text-right">
                    <div className={`font-mono text-4xl font-semibold tabular-nums ${riskColorClass(report.overallRiskScore)}`}>
                      {report.overallRiskScore}
                      <span className="text-base text-subtle">/100</span>
                    </div>
                    <div className="text-[11px] text-subtle">Synthetic-origin risk score</div>
                  </div>
                </div>

                <div className="h-2.5 w-full overflow-hidden rounded-full bg-elevated">
                  <div
                    className={`h-full transition-all duration-300 ${riskBarColor(report.overallRiskScore)}`}
                    style={{ width: `${report.overallRiskScore}%` }}
                  />
                </div>

                <p className="text-sm leading-relaxed text-muted">{report.executiveSummary}</p>

                {report.fallbackReason && (
                  <div className="rounded-md border border-amber-400/30 bg-amber-400/10 px-3.5 py-2.5 text-xs text-amber-200">
                    {report.fallbackReason}
                  </div>
                )}

                <div className="rounded-md border border-hairline bg-elevated px-3.5 py-2.5 text-xs text-muted">
                  <strong className="font-medium text-ink">Important disclaimer:</strong>{' '}
                  {report.disclaimer}
                </div>
              </div>

              {/* Signal Breakdown */}
              <div className="rounded-lg border border-hairline bg-surface p-5 space-y-4">
                <h3 className="text-sm font-semibold text-ink">Signal breakdown</h3>
                <div className="space-y-3.5">
                  {report.signalBreakdown.map((sig) => (
                    <div key={sig.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-ink">{sig.label}</span>
                        <span className={`font-mono tabular-nums font-medium ${riskColorClass(sig.score)}`}>
                          {sig.score}/100
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-elevated">
                        <div
                          className={`h-full ${riskBarColor(sig.score)}`}
                          style={{ width: `${sig.score}%` }}
                        />
                      </div>
                      <p className="text-xs text-subtle">{sig.interpretation}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Metadata / EXIF / Container Table */}
              <div className="rounded-lg border border-hairline bg-surface overflow-hidden">
                <div className="border-b border-hairline px-5 py-3.5">
                  <h3 className="text-sm font-semibold text-ink">Metadata, EXIF & container checks</h3>
                </div>
                <div className="divide-y divide-hairline">
                  {report.metadataChecks.map((chk, idx) => (
                    <div key={idx} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-ink">{chk.label}</div>
                        <div className="text-xs text-muted mt-0.5">{chk.detail}</div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 font-mono text-[11px] font-medium uppercase shrink-0 ${
                          chk.status === 'pass'
                            ? 'text-emerald-400'
                            : chk.status === 'warning'
                              ? 'text-amber-300'
                              : chk.status === 'flagged'
                                ? 'text-red-400'
                                : 'text-subtle'
                        }`}
                      >
                        {chk.status === 'pass' && <CheckCircle2 className="h-3.5 w-3.5" />}
                        {(chk.status === 'warning' || chk.status === 'flagged') && (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        )}
                        {chk.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Pass-by-Pass Audit */}
              <div className="rounded-lg border border-hairline bg-surface overflow-hidden">
                <div className="border-b border-hairline px-5 py-3.5">
                  <h3 className="text-sm font-semibold text-ink">5-pass analytical log</h3>
                </div>
                <div className="divide-y divide-hairline">
                  {report.passes.map((pass) => (
                    <div key={pass.passNumber} className="p-5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-sm font-medium text-ink">
                          {pass.passNumber}. {pass.name}
                        </div>
                        <div className="flex items-center gap-3 text-xs">
                          <span className="text-subtle">{pass.engine}</span>
                          <ModeTextTag mode={pass.mode} />
                          <span className={`font-mono font-semibold tabular-nums ${riskColorClass(pass.score)}`}>
                            {pass.score}/100
                          </span>
                        </div>
                      </div>
                      <p className="text-xs leading-relaxed text-muted">{pass.summary}</p>
                      <ul className="space-y-1 pt-1">
                        {pass.signals.map((s, i) => (
                          <li key={i} className="text-xs text-subtle">
                            — {s}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>

              {/* False-Positive Caveats & Next Steps */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-lg border border-hairline bg-surface p-5 space-y-2">
                  <h3 className="text-sm font-semibold text-ink">False-positive considerations</h3>
                  {report.falsePositiveNotes.map((n, i) => (
                    <p key={i} className="text-xs leading-relaxed text-muted">
                      — {n}
                    </p>
                  ))}
                </div>
                <div className="rounded-lg border border-hairline bg-surface p-5 space-y-2">
                  <h3 className="text-sm font-semibold text-ink">Recommended next checks</h3>
                  {report.recommendedNextSteps.map((n, i) => (
                    <p key={i} className="text-xs leading-relaxed text-muted">
                      — {n}
                    </p>
                  ))}
                </div>
              </div>
            </div>
          )}

          {history.length > 1 && (
            <div className="rounded-lg border border-hairline bg-surface overflow-hidden">
              <div className="border-b border-hairline px-5 py-3 text-xs font-medium text-muted">
                Recent session verifications
              </div>
              <div className="divide-y divide-hairline">
                {history.slice(0, 5).map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setReport(h)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-3 text-left hover:bg-elevated transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-ink">{h.sourceLabel}</div>
                      <MetaRow items={[h.inputKind, h.confidenceBand + ' confidence', h.mode]} />
                    </div>
                    <span className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${riskColorClass(h.overallRiskScore)}`}>
                      {h.overallRiskScore}/100
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
