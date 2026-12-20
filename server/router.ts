import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import {
  VERIFIER_DISCLAIMER,
  analyzeTextStylometry,
  clamp,
  classifyConfidenceBand,
  inspectBinaryMetadata,
  verdictFromRiskScore,
} from '../src/shared/forensics';
import type {
  VerificationPassResult,
  VerificationReport,
  VerifyInputKind,
} from '../src/shared/types';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isQuotaOrKeyError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
    return 'Gemini quota/rate limit reached (429). Switched cleanly to deterministic fallback preview.';
  }
  if (msg.includes('401') || msg.includes('403') || msg.includes('API_KEY_INVALID')) {
    return 'Gemini API key unavailable or invalid in Settings > Secrets. Using deterministic fallback preview.';
  }
  return 'Live Gemini pass unavailable temporarily. Using deterministic fallback preview.';
}

async function runGeminiJson<T>(
  ai: GoogleGenAI,
  systemInstruction: string,
  input:
    | string
    | Array<
        | { type: 'text'; text: string }
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'audio'; mime_type: string; data: string }
        | { type: 'video'; mime_type: string; data: string }
      >,
  schema: Record<string, unknown>
): Promise<T> {
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input,
    system_instruction: systemInstruction,
    store: false,
    generation_config: {
      thinking_level: 'low',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Empty response returned from Gemini interaction');
  }
  return JSON.parse(text) as T;
}

export async function expandPromptWithRouter(params: {
  prompt: string;
  target: 'image' | 'video' | 'music' | 'voice';
  style?: string;
}): Promise<{
  expandedPrompt: string;
  notes: string[];
  mode: 'live' | 'demo-fallback';
  engine: string;
  fallbackReason?: string;
}> {
  const ai = getGeminiClient();
  if (!ai) {
    return buildFallbackPromptExpansion(
      params.prompt,
      params.target,
      params.style,
      'GEMINI_API_KEY is not configured on the server. Returning structured preview expansion.'
    );
  }

  try {
    const data = await runGeminiJson<{ expandedPrompt: string; notes: string[] }>(
      ai,
      `You are a senior creative director for ENDERRA studio. Rewrite the user's brief into a crisp, production-ready ${params.target} prompt with concrete lighting, composition, texture, camera or acoustic direction, and no buzzword fluff. Return JSON matching the schema.`,
      `Target workflow: ${params.target}\nPreferred style: ${params.style || 'editorial studio realism'}\nBrief: ${params.prompt}`,
      {
        type: 'object',
        properties: {
          expandedPrompt: {
            type: 'string',
            description: 'Refined, vivid, studio-ready prompt between 45 and 110 words.',
          },
          notes: {
            type: 'array',
            items: { type: 'string' },
            description: '3 concise creative direction choices added.',
          },
        },
        required: ['expandedPrompt', 'notes'],
      }
    );

    return {
      expandedPrompt: data.expandedPrompt,
      notes: Array.isArray(data.notes) ? data.notes.slice(0, 4) : [],
      mode: 'live',
      engine: 'Gemini Helium Prompt Director',
    };
  } catch (err) {
    return buildFallbackPromptExpansion(
      params.prompt,
      params.target,
      params.style,
      isQuotaOrKeyError(err)
    );
  }
}

function buildFallbackPromptExpansion(
  prompt: string,
  target: 'image' | 'video' | 'music' | 'voice',
  style: string | undefined,
  reason: string
) {
  const base = prompt.trim();
  const suffixMap = {
    image:
      'Captured on medium-format optics with soft directional key lighting, subtle organic grain, calibrated color separation, authentic surface micro-texture, balanced negative space, and natural shadow falloff.',
    video:
      '24fps anamorphic cinema capture with measured slow dolly movement, motivated practical lighting, cohesive frame-to-frame physics, crisp atmospheric depth, and filmic highlight roll-off.',
    music:
      'Studio-mastered stereo mix featuring dynamic arrangement shifts, warm analog low-end compression, expressive vocal phrasing with natural breath pauses, crisp transient percussion, and wide acoustic room decay.',
    voice:
      'Intimate close-mic broadcast capture with neutral room acoustics, natural conversational pacing, clear consonant articulation, organic breath cadence, and restrained dynamic compression.',
  };

  return {
    expandedPrompt: `${base}${style ? ` Styled in ${style}.` : ''} ${suffixMap[target]}`,
    notes: [
      `Added ${target}-specific optical or acoustic production constraints.`,
      'Removed vague adjectives in favor of measurable light, motion, or timbre cues.',
      'Generated locally via fallback template while live Gemini key is unavailable.',
    ],
    mode: 'demo-fallback' as const,
    engine: 'ENDERRA Fallback Prompt Template',
    fallbackReason: reason,
  };
}

interface PassAiSchemaOutput {
  score: number;
  confidence: 'Low' | 'Moderate' | 'High';
  summary: string;
  signals: string[];
}

export async function runMultiPassVerification(params: {
  inputKind: VerifyInputKind;
  text?: string;
  url?: string;
  fileName?: string;
  mimeType?: string;
  base64Data?: string;
  creditsCharged: number;
}): Promise<VerificationReport> {
  const id = `ver_${crypto.randomBytes(6).toString('hex')}`;
  const createdAt = new Date().toISOString();
  const sourceLabel =
    params.fileName?.trim() ||
    params.url?.trim() ||
    (params.text ? `Text sample (${params.text.trim().split(/\s+/).length} words)` : 'Submitted input');

  // --- PASS 1: Deterministic Metadata, Container & Stylometry Forensics ---
  const meta = inspectBinaryMetadata(
    params.inputKind,
    params.fileName,
    params.mimeType,
    params.base64Data,
    params.url
  );
  const stylometry =
    params.inputKind === 'text' && params.text ? analyzeTextStylometry(params.text) : null;

  const pass1Score = clamp(
    (stylometry ? stylometry.heuristicRiskScore : 38) + meta.headerRiskBoost,
    6,
    95
  );
  const pass1Signals = [
    ...(stylometry ? stylometry.signals : []),
    ...meta.signatureHits.map((s) => `Container/URL provenance marker matched: ${s}`),
    ...(meta.signatureHits.length === 0 && !stylometry
      ? ['No explicit AI software markers surfaced in prefix header scan.']
      : []),
  ];

  const pass1: VerificationPassResult = {
    passNumber: 1,
    name: 'Metadata & Statistical Baseline',
    engine: 'ENDERRA Deterministic Forensics',
    mode: 'live',
    score: Math.round(pass1Score),
    confidence: stylometry && stylometry.wordCount >= 60 ? 'Moderate' : 'Low',
    summary: stylometry
      ? `Measured sentence burstiness (${stylometry.burstinessScore}/100), lexical uniqueness (${(stylometry.lexicalDiversity * 100).toFixed(1)}%), and ${stylometry.markerMatches.length} formulaic cliché matches.`
      : `Scanned ${meta.checks.length} header, filename, and container provenance checks (${meta.signatureHits.length} flagged marker${meta.signatureHits.length === 1 ? '' : 's'}).`,
    signals: pass1Signals,
  };

  const ai = getGeminiClient();
  const multimodalBlocks = buildGeminiInputBlocks(params);

  // If no Gemini key or insufficient input for Gemini multimodal, return transparent fallback
  if (!ai) {
    return buildFallbackVerificationReport({
      id,
      createdAt,
      inputKind: params.inputKind,
      sourceLabel,
      pass1,
      metaChecks: meta.checks,
      creditsCharged: params.creditsCharged,
      stylometry,
      fallbackReason:
        'GEMINI_API_KEY is not configured on the server. Pass 1 deterministic forensics ran live; Passes 2–5 ran in simulated preview fallback.',
    });
  }

  try {
    const passSchema = {
      type: 'object',
      properties: {
        score: {
          type: 'number',
          description: 'Synthetic-origin probability risk score from 0 (clearly human) to 100 (strongly AI-generated).',
        },
        confidence: {
          type: 'string',
          enum: ['Low', 'Moderate', 'High'],
        },
        summary: { type: 'string', description: 'Concise 2-sentence forensic finding.' },
        signals: {
          type: 'array',
          items: { type: 'string' },
          description: '2 to 4 concrete observations grounded strictly in the provided input.',
        },
      },
      required: ['score', 'confidence', 'summary', 'signals'],
    };

    const focusPrompts: Record<VerifyInputKind, [string, string, string]> = {
      text: [
        'PASS 2 — Surface & Lexical Forensics: Carefully re-read the text word by word. Evaluate phrasing predictability, generic hedging, unnatural polish, repetitive transition rhythm, and lack of lived specificity or idiosyncratic voice. Estimate synthetic-origin risk (0–100).',
        'PASS 3 — Structural & Semantic Depth Audit: Re-read the text focusing on argument structure, paragraph symmetry, concrete factual specificity vs plausible-sounding filler, emotional register flatness, and discourse entropy. Estimate synthetic-origin risk (0–100).',
        'PASS 4 — Adversarial Human-Origin Check (False-Positive Guard): Play devil’s advocate. Argue the strongest evidence that a human wrote, translated, or heavily copy-edited this text (domain jargon, deliberate style, non-native phrasing, corporate template, news wire style). Output a calibrated risk score (0–100) accounting for legitimate human explanations.',
      ],
      image: [
        'PASS 2 — Surface, Texture & Micro-Artifact Inspection: Inspect the image closely multiple times (center, edges, shadows, reflections, skin/fabric/metal textures, fine typography, geometric parallel lines, noise grain consistency). Look for diffusion smoothness, melting edges, impossible joins, or synthetic symmetry. Estimate AI-generation risk (0–100).',
        'PASS 3 — Physical Lighting, Optics & Perspective Audit: Re-examine lighting direction consistency, cast shadow sharpness, lens depth-of-field falloff, chromatic aberration, reflections inside metallic/glass surfaces, and object proportions. Estimate AI-generation risk (0–100).',
        'PASS 4 — Adversarial Camera-Authenticity Check (False-Positive Guard): Evaluate explanations for any unusual textures that could come from genuine photography (HDR toning, compression artifacts, macro stacking, heavy grading, studio lighting, real-world blemishes). Output a calibrated risk score (0–100).',
      ],
      video: [
        'PASS 2 — Frame Artifact & Temporal Coherence Audit: Examine the provided video/description carefully across subjects, edges, background stability, hands/faces, motion blur, and flickering textures. Look for morphing, floating shadows, or synthetic smoothness. Estimate AI-generation risk (0–100).',
        'PASS 3 — Physics, Camera Optics & Editing Consistency: Re-check momentum, gravity, lighting continuity across motion, lens geometry, and audio-visual sync clues (if audio present). Estimate AI-generation risk (0–100).',
        'PASS 4 — Adversarial Post-Production Check (False-Positive Guard): Account for authentic CGI/VFX, stabilization warping, low-bitrate streaming compression, slow-motion interpolation, or color grading that can mimic AI artifacts. Output a calibrated risk score (0–100).',
      ],
      audio: [
        'PASS 2 — Vocal Acoustics & Spectral Artifact Pass: Inspect the audio/song details carefully for unnatural vocal timbre smoothness, robotic formant transitions, phasey stereo reverb, breathing absence, or harsh high-frequency synthesis sheen. Estimate AI-generation risk (0–100).',
        'PASS 3 — Musical Structure, Cadence & Lyric Pattern Pass: Audit melody/harmony repetition, drum micro-timing quantization, cliché lyric rhyming, and emotional dynamic range across phrases. Estimate AI-generation risk (0–100).',
        'PASS 4 — Adversarial Studio-Production Check (False-Positive Guard): Account for heavy Auto-Tune/Melodyne, quantized DAW grids, vocal compression, sample packs, or mastered pop production used by real human artists. Output a calibrated risk score (0–100).',
      ],
    };

    const [p2Prompt, p3Prompt, p4Prompt] = focusPrompts[params.inputKind];
    const baseSystem =
      'You are an objective digital forensics analyst inside ENDERRA AI Verifier. Be rigorous, skeptical, and calibrated—avoid extreme 0 or 100 claims unless unmistakable evidence exists. Never claim legal certainty.';

    const [r2, r3, r4] = await Promise.all([
      runGeminiJson<PassAiSchemaOutput>(
        ai,
        `${baseSystem}\n${p2Prompt}`,
        multimodalBlocks,
        passSchema
      ),
      runGeminiJson<PassAiSchemaOutput>(
        ai,
        `${baseSystem}\n${p3Prompt}`,
        multimodalBlocks,
        passSchema
      ),
      runGeminiJson<PassAiSchemaOutput>(
        ai,
        `${baseSystem}\n${p4Prompt}`,
        multimodalBlocks,
        passSchema
      ),
    ]);

    const pass2: VerificationPassResult = {
      passNumber: 2,
      name: 'Surface & Artifact Inspection',
      engine: 'Gemini Helium (Pass 2)',
      mode: 'live',
      score: Math.round(clamp(r2.score, 0, 100)),
      confidence: r2.confidence,
      summary: r2.summary,
      signals: r2.signals,
    };

    const pass3: VerificationPassResult = {
      passNumber: 3,
      name: 'Structural & Coherence Audit',
      engine: 'Gemini Helium (Pass 3)',
      mode: 'live',
      score: Math.round(clamp(r3.score, 0, 100)),
      confidence: r3.confidence,
      summary: r3.summary,
      signals: r3.signals,
    };

    const pass4: VerificationPassResult = {
      passNumber: 4,
      name: 'Adversarial False-Positive Check',
      engine: 'Gemini Helium (Pass 4)',
      mode: 'live',
      score: Math.round(clamp(r4.score, 0, 100)),
      confidence: r4.confidence,
      summary: r4.summary,
      signals: r4.signals,
    };

    // --- PASS 5: Consensus Cross-Verification Synthesis ---
    const synthData = await runGeminiJson<{
      overallRiskScore: number;
      confidenceBand: 'Low' | 'Moderate' | 'High';
      executiveSummary: string;
      falsePositiveNotes: string[];
      recommendedNextSteps: string[];
    }>(
      ai,
      `${baseSystem}\nPASS 5 — Cross-Pass Consensus Synthesizer: Reconcile Passes 1–4 objectively. Weight deterministic provenance markers and adversarial human explanations heavily. Never overstate certainty.`,
      `Input type: ${params.inputKind}\nSource: ${sourceLabel}\n\nPass 1 (Deterministic Baseline): score=${pass1.score}, summary="${pass1.summary}", signals=${JSON.stringify(pass1.signals)}\nPass 2 (Surface): score=${pass2.score}, summary="${pass2.summary}", signals=${JSON.stringify(pass2.signals)}\nPass 3 (Structural): score=${pass3.score}, summary="${pass3.summary}", signals=${JSON.stringify(pass3.signals)}\nPass 4 (Adversarial Check): score=${pass4.score}, summary="${pass4.summary}", signals=${JSON.stringify(pass4.signals)}`,
      {
        type: 'object',
        properties: {
          overallRiskScore: { type: 'number' },
          confidenceBand: { type: 'string', enum: ['Low', 'Moderate', 'High'] },
          executiveSummary: { type: 'string' },
          falsePositiveNotes: { type: 'array', items: { type: 'string' } },
          recommendedNextSteps: { type: 'array', items: { type: 'string' } },
        },
        required: [
          'overallRiskScore',
          'confidenceBand',
          'executiveSummary',
          'falsePositiveNotes',
          'recommendedNextSteps',
        ],
      }
    );

    const overall = Math.round(clamp(synthData.overallRiskScore, 3, 97));
    const pass5: VerificationPassResult = {
      passNumber: 5,
      name: 'Cross-Pass Consensus Synthesis',
      engine: 'Gemini Helium (Pass 5)',
      mode: 'live',
      score: overall,
      confidence: synthData.confidenceBand,
      summary: synthData.executiveSummary,
      signals: [
        `Reconciled 4 prior passes (range ${Math.min(pass1.score, pass2.score, pass3.score, pass4.score)}–${Math.max(pass1.score, pass2.score, pass3.score, pass4.score)}).`,
        ...synthData.falsePositiveNotes.slice(0, 2),
      ],
    };

    return {
      id,
      createdAt,
      inputKind: params.inputKind,
      sourceLabel,
      mode: 'live',
      overallRiskScore: overall,
      confidenceBand: synthData.confidenceBand,
      verdictLabel: verdictFromRiskScore(overall),
      passesCompleted: 5,
      passes: [pass1, pass2, pass3, pass4, pass5],
      signalBreakdown: [
        {
          label: 'Metadata & statistical baseline',
          score: pass1.score,
          interpretation: 'EXIF/C2PA header markers, URL domain check, and quantitative burstiness.',
        },
        {
          label: 'Surface & artifact inspection',
          score: pass2.score,
          interpretation: 'Fine-grained texture, lexical phrasing, or acoustic artifact cues.',
        },
        {
          label: 'Structural & coherence audit',
          score: pass3.score,
          interpretation: 'Physical lighting, discourse entropy, temporal motion, or arrangement symmetry.',
        },
        {
          label: 'Adversarial calibration check',
          score: pass4.score,
          interpretation: 'Stress-tested against legitimate human editing, grading, or compression.',
        },
      ],
      metadataChecks: meta.checks,
      executiveSummary: synthData.executiveSummary,
      falsePositiveNotes: synthData.falsePositiveNotes,
      recommendedNextSteps: synthData.recommendedNextSteps,
      disclaimer: VERIFIER_DISCLAIMER,
      creditsCharged: params.creditsCharged,
    };
  } catch (err) {
    return buildFallbackVerificationReport({
      id,
      createdAt,
      inputKind: params.inputKind,
      sourceLabel,
      pass1,
      metaChecks: meta.checks,
      creditsCharged: params.creditsCharged,
      stylometry,
      fallbackReason: isQuotaOrKeyError(err),
    });
  }
}

function buildGeminiInputBlocks(params: {
  inputKind: VerifyInputKind;
  text?: string;
  url?: string;
  fileName?: string;
  mimeType?: string;
  base64Data?: string;
}) {
  const blocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
    | { type: 'audio'; mime_type: string; data: string }
    | { type: 'video'; mime_type: string; data: string }
  > = [];

  if (params.base64Data && params.mimeType) {
    if (params.inputKind === 'image' && params.mimeType.startsWith('image/')) {
      blocks.push({ type: 'image', mime_type: params.mimeType, data: params.base64Data });
    } else if (params.inputKind === 'audio' && params.mimeType.startsWith('audio/')) {
      blocks.push({ type: 'audio', mime_type: params.mimeType, data: params.base64Data });
    } else if (params.inputKind === 'video' && params.mimeType.startsWith('video/')) {
      blocks.push({ type: 'video', mime_type: params.mimeType, data: params.base64Data });
    }
  }

  const contextLines = [
    `Verification target: ${params.inputKind}`,
    params.fileName ? `Filename: ${params.fileName}` : null,
    params.url ? `Submitted URL (metadata reference only): ${params.url}` : null,
    params.text ? `Content:\n"""\n${params.text.slice(0, 14000)}\n"""` : null,
    !params.base64Data && params.inputKind !== 'text'
      ? 'NOTE: No raw media file bytes were attached. Base your assessment conservatively on the URL/filename/description provided, lower your confidence band, and explicitly request an uploaded file for pixel/frame/spectral inspection.'
      : null,
  ]
    .filter(Boolean)
    .join('\n');

  blocks.push({ type: 'text', text: contextLines });
  return blocks;
}

function buildFallbackVerificationReport(params: {
  id: string;
  createdAt: string;
  inputKind: VerifyInputKind;
  sourceLabel: string;
  pass1: VerificationPassResult;
  metaChecks: VerificationReport['metadataChecks'];
  creditsCharged: number;
  stylometry: ReturnType<typeof analyzeTextStylometry> | null;
  fallbackReason: string;
}): VerificationReport {
  const base = params.pass1.score;
  const p2Score = Math.round(clamp(base + (params.stylometry ? 4 : -2), 10, 92));
  const p3Score = Math.round(clamp(base + (params.stylometry ? -3 : 5), 10, 90));
  const p4Score = Math.round(clamp(base - 8, 8, 85));
  const overall = Math.round((base * 0.35 + p2Score * 0.25 + p3Score * 0.2 + p4Score * 0.2));
  const spread =
    Math.max(base, p2Score, p3Score, p4Score) - Math.min(base, p2Score, p3Score, p4Score);
  const sufficient = params.stylometry ? params.stylometry.wordCount >= 60 : false;
  const confidenceBand = classifyConfidenceBand(spread, sufficient);

  const passes: VerificationPassResult[] = [
    params.pass1,
    {
      passNumber: 2,
      name: 'Surface & Artifact Inspection',
      engine: 'ENDERRA Heuristic Fallback',
      mode: 'demo-fallback',
      score: p2Score,
      confidence: 'Low',
      summary:
        'Simulated preview pass estimating surface regularity from Pass 1 baseline because live Gemini pass was unavailable.',
      signals: ['Connect server GEMINI_API_KEY for full multimodal surface inspection.'],
    },
    {
      passNumber: 3,
      name: 'Structural & Coherence Audit',
      engine: 'ENDERRA Heuristic Fallback',
      mode: 'demo-fallback',
      score: p3Score,
      confidence: 'Low',
      summary:
        'Simulated structural audit derived from deterministic lexical variance and container headers.',
      signals: ['Live semantic/lighting coherence reasoning activates automatically when Gemini responds.'],
    },
    {
      passNumber: 4,
      name: 'Adversarial False-Positive Check',
      engine: 'ENDERRA Heuristic Fallback',
      mode: 'demo-fallback',
      score: p4Score,
      confidence: 'Low',
      summary:
        'Applied conservative downward adjustment to avoid over-flagging edited, translated, or compressed content.',
      signals: ['Human copy-editing and social compression frequently reduce burstiness and strip EXIF.'],
    },
    {
      passNumber: 5,
      name: 'Cross-Pass Consensus Synthesis',
      engine: 'ENDERRA Heuristic Fallback',
      mode: 'demo-fallback',
      score: overall,
      confidence: confidenceBand,
      summary: `Composite baseline score of ${overall}/100 (${verdictFromRiskScore(overall).toLowerCase()}). Treat this as a preliminary heuristic signal until live Gemini verification is available.`,
      signals: [params.fallbackReason],
    },
  ];

  return {
    id: params.id,
    createdAt: params.createdAt,
    inputKind: params.inputKind,
    sourceLabel: params.sourceLabel,
    mode: 'demo-fallback',
    overallRiskScore: overall,
    confidenceBand,
    verdictLabel: verdictFromRiskScore(overall),
    passesCompleted: 5,
    passes,
    signalBreakdown: [
      {
        label: 'Metadata & statistical baseline',
        score: params.pass1.score,
        interpretation: 'Measured directly from uploaded file headers and/or text stylometry.',
      },
      {
        label: 'Surface & artifact inspection',
        score: p2Score,
        interpretation: 'Simulated preview estimate pending live Gemini inspection.',
      },
      {
        label: 'Structural & coherence audit',
        score: p3Score,
        interpretation: 'Simulated preview estimate pending live Gemini inspection.',
      },
      {
        label: 'Adversarial calibration check',
        score: p4Score,
        interpretation: 'Conservative discount for legitimate human editing/compression.',
      },
    ],
    metadataChecks: params.metaChecks,
    executiveSummary: `Pass 1 deterministic forensics completed live. Passes 2–5 ran in simulated fallback preview (${params.fallbackReason}).`,
    falsePositiveNotes: [
      'Short samples, legal/corporate templates, and non-native English writing often appear artificially uniform.',
      'Messaging apps and social platforms routinely strip camera EXIF metadata from genuine photographs.',
    ],
    recommendedNextSteps: [
      'Request the original uncompressed source file or RAW camera capture if available.',
      'Cross-check author publication history and reverse-search the media source.',
    ],
    disclaimer: VERIFIER_DISCLAIMER,
    creditsCharged: params.creditsCharged,
    fallbackReason: params.fallbackReason,
  };
}
