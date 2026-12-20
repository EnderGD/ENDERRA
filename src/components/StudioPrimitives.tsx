import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, Volume2 } from 'lucide-react';
import type { ModelMode } from '../shared/types';

export function MetaRow({ items }: { items: Array<string | number | undefined | null> }) {
  const clean = items.filter((i) => i !== undefined && i !== null && String(i).trim() !== '');
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted">
      {clean.map((item, idx) => (
        <React.Fragment key={idx}>
          {idx > 0 && (
            <span aria-hidden="true" className="text-subtle">
              ·
            </span>
          )}
          <span className="tabular-nums">{item}</span>
        </React.Fragment>
      ))}
    </div>
  );
}

export function ModeTextTag({ mode }: { mode: ModelMode }) {
  if (mode === 'live') {
    return (
      <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-emerald-400 whitespace-nowrap">
        Live Gemini
      </span>
    );
  }
  return (
    <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-amber-300 whitespace-nowrap">
      Simulated Preview
    </span>
  );
}

export function CostLabel({ cost, suffix = 'cr' }: { cost: number; suffix?: string }) {
  return (
    <span className="font-mono text-xs tabular-nums text-muted whitespace-nowrap">
      {cost} {suffix}
    </span>
  );
}

export function SafeStudioImage({
  src,
  alt,
  className = '',
  fallbackTitle,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#161b24] via-[#11141b] to-[#0a0c10] text-center p-6 ${className}`}
      >
        <span className="font-display text-sm font-medium text-ink">{fallbackTitle}</span>
        <span className="mt-1 text-xs text-muted">Preview asset</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

const WAVE_BARS = [
  24, 38, 62, 48, 76, 88, 54, 42, 68, 92, 74, 45, 58, 82, 64, 38, 52, 78, 94, 66,
  44, 60, 84, 72, 48, 36, 70, 86, 56, 40, 62, 78, 50, 32, 46, 68, 54, 38, 28, 22,
];

/**
 * Interactive Web Audio–powered mock studio waveform player (synthesizes a subtle
 * warm chord pulse in-browser when playing simulated tracks so playback truly works).
 */
export function StudioAudioPlayer({
  title,
  subtitle,
  durationLabel = '02:48',
  watermarkLabel,
}: {
  title: string;
  subtitle: string;
  durationLabel?: string;
  watermarkLabel?: string;
}) {
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(18);
  const timerRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const togglePlay = () => {
    if (playing) {
      setPlaying(false);
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (gainRef.current && audioCtxRef.current) {
        gainRef.current.gain.setTargetAtTime(0, audioCtxRef.current.currentTime, 0.05);
      }
      return;
    }

    setPlaying(true);
    try {
      if (!audioCtxRef.current) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const gain = ctx.createGain();
          gain.gain.value = 0.03;
          gain.connect(ctx.destination);

          const osc1 = ctx.createOscillator();
          const osc2 = ctx.createOscillator();
          osc1.type = 'sine';
          osc2.type = 'triangle';
          osc1.frequency.value = 146.83; // D3
          osc2.frequency.value = 220.0; // A3
          osc1.connect(gain);
          osc2.connect(gain);
          osc1.start();
          osc2.start();

          audioCtxRef.current = ctx;
          gainRef.current = gain;
        }
      } else if (gainRef.current) {
        if (audioCtxRef.current.state === 'suspended') {
          audioCtxRef.current.resume().catch(() => {});
        }
        gainRef.current.gain.setTargetAtTime(0.03, audioCtxRef.current.currentTime, 0.08);
      }
    } catch {
      // Headless browsers without audio output still animate progress smoothly
    }

    timerRef.current = window.setInterval(() => {
      setProgress((prev) => (prev >= 100 ? 0 : prev + 1.5));
    }, 180);
  };

  return (
    <div className="rounded-lg border border-hairline bg-elevated p-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? `Pause ${title}` : `Play ${title}`}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-accent text-[#0a0c10] hover:bg-accent-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
          </button>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-ink">{title}</div>
            <div className="truncate text-xs text-muted">{subtitle}</div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 text-xs font-mono tabular-nums text-muted">
          <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{durationLabel}</span>
        </div>
      </div>

      <div className="mt-4 flex h-12 items-end gap-[3px]" aria-hidden="true">
        {WAVE_BARS.map((height, idx) => {
          const pct = (idx / WAVE_BARS.length) * 100;
          const active = pct <= progress;
          return (
            <button
              key={idx}
              type="button"
              tabIndex={-1}
              onClick={() => setProgress(pct)}
              className={`flex-1 rounded-[1px] transition-colors ${
                active ? 'bg-accent' : 'bg-[#2a3140] hover:bg-[#3a4357]'
              }`}
              style={{ height: `${height}%` }}
            />
          );
        })}
      </div>

      <div className="mt-3 flex items-center justify-between text-[11px] text-subtle">
        <span>Simulated audio preview tone</span>
        {watermarkLabel && <span className="text-muted">{watermarkLabel}</span>}
      </div>
    </div>
  );
}

export function formatCountdown(isoTimestamp: string, nowMs: number): string {
  const diff = Math.max(0, Date.parse(isoTimestamp) - nowMs);
  if (diff === 0) return 'Ready now';
  const totalSec = Math.floor(diff / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
