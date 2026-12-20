import test from 'node:test';
import assert from 'node:assert/strict';
import { MODEL_REGISTRY, filterModels, getModelById } from './modelRegistry';
import { DEFAULT_ECONOMICS_INPUTS, calculateUnitEconomics } from './economics';
import {
  analyzeTextStylometry,
  classifyConfidenceBand,
  inspectBinaryMetadata,
  verdictFromRiskScore,
} from './forensics';

test('model registry contains 25-40 well-formed entries across required modalities', () => {
  assert.ok(
    MODEL_REGISTRY.length >= 25 && MODEL_REGISTRY.length <= 40,
    `Expected 25-40 models, got ${MODEL_REGISTRY.length}`
  );
  const modalities = new Set(MODEL_REGISTRY.map((m) => m.modality));
  for (const required of ['text', 'image', 'video', 'song', 'voice-clone', 'vocal-translate', 'verifier']) {
    assert.ok(modalities.has(required as never), `Missing modality: ${required}`);
  }
  const geminiLive = getModelById('enderra-multipass-text');
  assert.equal(geminiLive?.mode, 'live');
  const filtered = filterModels('runway', 'video', 'byok', 'demo-fallback');
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'runway-gen4-turbo');
});

test('unit economics calculator computes consistent revenue, burn, and break-even', () => {
  const out = calculateUnitEconomics(DEFAULT_ECONOMICS_INPUTS);
  assert.ok(out.payingUsers > 0);
  assert.equal(out.payingUsers + out.freeUsers, DEFAULT_ECONOMICS_INPUTS.totalMonthlyActiveUsers);
  assert.ok(Math.abs(out.grossRevenueUsd - out.payingUsers * DEFAULT_ECONOMICS_INPUTS.monthlyProPriceUsd) < 0.01);
  assert.ok(Math.abs(out.netProfitUsd - (out.grossRevenueUsd - out.totalCostUsd)) < 0.01);
  assert.ok(out.breakEvenConversionPct > 0 && out.breakEvenConversionPct < 100);

  const zero = calculateUnitEconomics({ ...DEFAULT_ECONOMICS_INPUTS, totalMonthlyActiveUsers: 0 });
  assert.equal(zero.payingUsers, 0);
  assert.equal(zero.grossRevenueUsd, 0);
});

test('stylometry detector separates formulaic AI sample from organic human prose', () => {
  const aiSample =
    'In conclusion, it is important to note that navigating the complexities of modern media requires a holistic approach. Furthermore, this ever-evolving landscape underscores the crucial role of verification frameworks—seamlessly serving as a testament to our collective commitment.';
  const humanSample =
    'Picked up a dented 1988 Nikkor 50mm lens outside Antwerp for forty euros. The focus ring sticks when it drops below freezing, probably dried grease. Wide open at dusk though, streetlights bloom into this messy amber halo I love.';

  const aiStats = analyzeTextStylometry(aiSample);
  const humanStats = analyzeTextStylometry(humanSample);

  assert.ok(aiStats.markerMatches.length >= 4);
  assert.ok(
    aiStats.heuristicRiskScore > humanStats.heuristicRiskScore,
    `Expected AI risk (${aiStats.heuristicRiskScore}) > human risk (${humanStats.heuristicRiskScore})`
  );
  assert.equal(verdictFromRiskScore(82), 'High likelihood of synthetic origin');
  assert.equal(verdictFromRiskScore(22), 'Predominantly organic / human indicators');
});

test('binary metadata inspector flags known generator signatures and domain markers', () => {
  const fakeHeader = btoa('XXXX_midjourney_c2pa_jumb_metadata_header_payload');
  const res = inspectBinaryMetadata(
    'image',
    'midjourney_portrait_01.png',
    'image/png',
    fakeHeader,
    'https://midjourney.com/sample.png'
  );
  assert.ok(res.signatureHits.includes('midjourney'));
  assert.ok(res.signatureHits.includes('c2pa'));
  assert.ok(res.headerRiskBoost >= 30);
  assert.equal(classifyConfidenceBand(10, true), 'High');
  assert.equal(classifyConfidenceBand(10, false), 'Low');
});
