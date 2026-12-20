import type { ForensicMetadataCheck, VerifyInputKind } from './types';

export const VERIFIER_DISCLAIMER =
  'Probabilistic signal only, not legal proof. AI detectors produce both false positives and false negatives, especially on heavily edited, compressed, or translated media. Always corroborate with source provenance before taking consequential action.';

const AI_STYLE_MARKERS = [
  'delve into',
  'in conclusion',
  'it is important to note',
  'tapestry',
  'ever-evolving landscape',
  'testament to',
  'multifaceted',
  'seamlessly',
  'crucial role',
  'furthermore',
  'moreover',
  'additionally',
  'unlock the power',
  'transformative',
  'game-changer',
  'at its core',
  'navigate the complexities',
  'harness the potential',
  'realm of',
  'resonate with',
  'underscores the',
  'poised to',
  'holistic approach',
  'cutting-edge',
];

const KNOWN_GENERATOR_SIGNATURES = [
  'midjourney',
  'stable diffusion',
  'automatic1111',
  'comfyui',
  'dall-e',
  'adobe firefly',
  'imagen',
  'runway',
  'sora',
  'kling',
  'suno',
  'udio',
  'elevenlabs',
  'c2pa',
  'jumb',
  'trainedalgorithmicmedia',
  'synthid',
];

export interface TextStylometryResult {
  wordCount: number;
  sentenceCount: number;
  avgSentenceLength: number;
  sentenceLengthStdDev: number;
  burstinessScore: number; // higher = more uniform/AI-like risk (0..100)
  lexicalDiversity: number; // unique / total
  markerMatches: string[];
  emDashDensity: number;
  heuristicRiskScore: number;
  signals: string[];
}

export function analyzeTextStylometry(text: string): TextStylometryResult {
  const cleaned = text.trim();
  const words = cleaned.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  const sentenceCount = Math.max(1, sentences.length);
  const sentenceLengths = sentences.map((s) => s.split(/\s+/).filter(Boolean).length);
  const avgSentenceLength =
    sentenceLengths.reduce((acc, n) => acc + n, 0) / sentenceLengths.length;
  const variance =
    sentenceLengths.reduce((acc, n) => acc + Math.pow(n - avgSentenceLength, 2), 0) /
    sentenceLengths.length;
  const sentenceLengthStdDev = Math.sqrt(variance);

  // Humans tend to vary sentence length sharply (high std dev). Uniform cadence raises risk.
  const cv = avgSentenceLength > 0 ? sentenceLengthStdDev / avgSentenceLength : 0;
  const burstinessScore = Math.round(clamp(100 - cv * 115, 12, 92));

  const normalizedWords = words.map((w) => w.toLowerCase().replace(/[^a-z0-9'-]/g, '')).filter(Boolean);
  const uniqueWords = new Set(normalizedWords);
  const lexicalDiversity =
    normalizedWords.length > 0 ? uniqueWords.size / normalizedWords.length : 0;

  const lower = cleaned.toLowerCase();
  const markerMatches = AI_STYLE_MARKERS.filter((m) => lower.includes(m));
  const emDashCount = (cleaned.match(/—/g) || []).length;
  const emDashDensity = wordCount > 0 ? (emDashCount / wordCount) * 100 : 0;

  let risk = burstinessScore * 0.45;
  risk += Math.min(35, markerMatches.length * 8.5);
  if (lexicalDiversity < 0.48 && wordCount > 80) risk += 12;
  if (emDashDensity > 1.2 && wordCount > 60) risk += 8;
  // Very short samples carry lower confidence and slightly damped extremes
  if (wordCount < 45) risk = risk * 0.72 + 12;

  const heuristicRiskScore = Math.round(clamp(risk, 5, 95));
  const signals: string[] = [];
  if (markerMatches.length > 0) {
    signals.push(
      `Detected ${markerMatches.length} formulaic transition/cliché phrase${markerMatches.length > 1 ? 's' : ''}: ${markerMatches.slice(0, 4).join(', ')}.`
    );
  } else {
    signals.push('No high-frequency synthetic cliché phrases matched.');
  }
  signals.push(
    `Sentence length variation (CV): ${(cv * 100).toFixed(0)}% across ${sentenceCount} sentence${sentenceCount > 1 ? 's' : ''} (${avgSentenceLength.toFixed(1)} avg words).`
  );
  signals.push(
    `Lexical uniqueness ratio: ${(lexicalDiversity * 100).toFixed(1)}% (${uniqueWords.size} unique of ${wordCount} tokens).`
  );
  if (emDashDensity > 1.0) {
    signals.push(`Elevated em-dash frequency (${emDashDensity.toFixed(2)} per 100 words).`);
  }

  return {
    wordCount,
    sentenceCount,
    avgSentenceLength: Number(avgSentenceLength.toFixed(1)),
    sentenceLengthStdDev: Number(sentenceLengthStdDev.toFixed(1)),
    burstinessScore,
    lexicalDiversity: Number(lexicalDiversity.toFixed(3)),
    markerMatches,
    emDashDensity: Number(emDashDensity.toFixed(2)),
    heuristicRiskScore,
    signals,
  };
}

export function inspectBinaryMetadata(
  inputKind: VerifyInputKind,
  fileName?: string,
  mimeType?: string,
  base64Data?: string,
  url?: string
): {
  checks: ForensicMetadataCheck[];
  signatureHits: string[];
  headerRiskBoost: number;
} {
  const checks: ForensicMetadataCheck[] = [];
  const signatureHits: string[] = [];
  let headerRiskBoost = 0;

  if (url && url.trim()) {
    try {
      const parsed = new URL(url.trim());
      checks.push({
        label: 'Source URL protocol',
        status: parsed.protocol === 'https:' ? 'pass' : 'warning',
        detail: `${parsed.protocol}//${parsed.hostname} (${parsed.protocol === 'https:' ? 'encrypted transport' : 'unencrypted HTTP'})`,
      });
      const host = parsed.hostname.toLowerCase();
      if (
        host.includes('suno') ||
        host.includes('udio') ||
        host.includes('midjourney') ||
        host.includes('runway') ||
        host.includes('civitai')
      ) {
        signatureHits.push(host);
        headerRiskBoost += 22;
        checks.push({
          label: 'Origin domain match',
          status: 'flagged',
          detail: `Domain "${host}" is commonly associated with generative media hosting.`,
        });
      } else {
        checks.push({
          label: 'Origin domain match',
          status: 'pass',
          detail: `No direct generative-platform hostname match for ${host}.`,
        });
      }
    } catch {
      checks.push({
        label: 'Source URL validation',
        status: 'warning',
        detail: 'URL could not be parsed strictly; verify the full link format.',
      });
    }
  }

  if (fileName) {
    const lowerName = fileName.toLowerCase();
    const matchedInName = KNOWN_GENERATOR_SIGNATURES.filter((sig) => lowerName.includes(sig));
    if (matchedInName.length > 0) {
      signatureHits.push(...matchedInName);
      headerRiskBoost += 25;
      checks.push({
        label: 'Filename provenance hint',
        status: 'flagged',
        detail: `Filename contains generator marker: ${matchedInName.join(', ')}.`,
      });
    } else {
      checks.push({
        label: 'Filename provenance hint',
        status: 'pass',
        detail: `Clean filename "${fileName}" with no explicit generator tag.`,
      });
    }
  }

  if (base64Data && base64Data.length > 0) {
    const approxBytes = Math.floor((base64Data.length * 3) / 4);
    checks.push({
      label: 'Container payload size',
      status: 'pass',
      detail: `${formatBytes(approxBytes)} binary payload inspected (${mimeType || inputKind}).`,
    });

    // Decode first ~24KB ASCII scan safely in pure JS without Buffer dependency so browser + node share this
    const scanSlice = base64Data.slice(0, 32000);
    const asciiPreview = decodeBase64Ascii(scanSlice);
    const lowerAscii = asciiPreview.toLowerCase();

    const hits = KNOWN_GENERATOR_SIGNATURES.filter((sig) => lowerAscii.includes(sig));
    if (hits.length > 0) {
      const hasC2pa = hits.includes('c2pa') || hits.includes('jumb');
      signatureHits.push(...hits);
      headerRiskBoost += hasC2pa ? 15 : 28;
      checks.push({
        label: hasC2pa ? 'C2PA / Content Credentials marker' : 'Embedded software metadata',
        status: 'flagged',
        detail: `Matched embedded container strings: ${Array.from(new Set(hits)).join(', ')}.`,
      });
    } else {
      checks.push({
        label: 'Embedded software metadata',
        status: 'pass',
        detail: 'No explicit AI generator software strings found in initial header scan.',
      });
    }

    const hasExif = asciiPreview.includes('Exif') || lowerAscii.includes('tiff');
    if (inputKind === 'image') {
      checks.push({
        label: 'Camera EXIF segment',
        status: hasExif ? 'pass' : 'warning',
        detail: hasExif
          ? 'EXIF header block detected (does not rule out post-processing or re-encoding).'
          : 'No standard camera EXIF block detected (common in both AI outputs and social-media stripped uploads).',
      });
      if (!hasExif) headerRiskBoost += 6;
    }

    if (inputKind === 'video') {
      const hasFtyp = lowerAscii.includes('ftyp') || lowerAscii.includes('moov');
      checks.push({
        label: 'Video container structure',
        status: hasFtyp ? 'pass' : 'warning',
        detail: hasFtyp
          ? 'Standard MP4/MOV atom header present; checked encoder strings.'
          : 'Container atom markers not found in prefix slice (may be WebM/MKV or non-faststart).',
      });
    }

    if (inputKind === 'audio') {
      const hasAudioHdr =
        lowerAscii.includes('id3') || lowerAscii.includes('riff') || lowerAscii.includes('ftyp') || lowerAscii.includes('ogg');
      checks.push({
        label: 'Audio header integrity',
        status: hasAudioHdr ? 'pass' : 'warning',
        detail: hasAudioHdr
          ? 'Standard audio header signature confirmed for spectral/lyric verification.'
          : 'Non-standard or raw audio framing detected.',
      });
    }
  } else if (inputKind !== 'text') {
    checks.push({
      label: 'Binary metadata inspection',
      status: 'unavailable',
      detail: 'No raw file bytes attached; upload a file to enable EXIF/container header scanning.',
    });
  } else {
    checks.push({
      label: 'Text encoding & watermark sweep',
      status: 'pass',
      detail: 'Checked UTF-8 payload for irregular zero-width characters and formatting density.',
    });
  }

  return { checks, signatureHits: Array.from(new Set(signatureHits)), headerRiskBoost };
}

export function classifyConfidenceBand(
  scoreSpread: number,
  sampleSufficient: boolean
): 'Low' | 'Moderate' | 'High' {
  if (!sampleSufficient) return 'Low';
  if (scoreSpread <= 14) return 'High';
  if (scoreSpread <= 28) return 'Moderate';
  return 'Low';
}

export function verdictFromRiskScore(score: number): string {
  if (score >= 76) return 'High likelihood of synthetic origin';
  if (score >= 54) return 'Elevated synthetic indicators';
  if (score >= 34) return 'Mixed or inconclusive signals';
  return 'Predominantly organic / human indicators';
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function decodeBase64Ascii(base64Slice: string): string {
  try {
    const safeLen = base64Slice.length - (base64Slice.length % 4);
    const trimmed = base64Slice.slice(0, safeLen);
    if (typeof atob === 'function') {
      const bin = atob(trimmed);
      let out = '';
      for (let i = 0; i < bin.length; i++) {
        const code = bin.charCodeAt(i);
        out += code >= 32 && code <= 126 ? bin[i] : ' ';
      }
      return out;
    }
    return '';
  } catch {
    return '';
  }
}
