import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase, seedDatabaseIfEmpty } from '../db.js';
import {
  haversineMeters,
  runImageAnalysisAgent,
  runDescriptionAnalysisAgent,
  generateVerificationQuestions,
  evaluateVerificationAnswers,
} from '../ai/engine.js';
import type { ItemReport, MatchRecord } from '../types.js';

before(() => {
  initDatabase();
  seedDatabaseIfEmpty();
});

describe('AI Multi-Agent Engine', () => {
  it('computes accurate Haversine distance in meters', () => {
    const d = haversineMeters(37.8719, -122.2595, 37.8721, -122.2592);
    assert.ok(d > 10 && d < 60, `Expected ~34m, got ${d}m`);
  });

  it('Image Analysis Agent extracts structured attributes in mock mode', async () => {
    const res = await runImageAnalysisAgent('test-itm-1', [], 'Black Samsung smartphone', 'Electronics');
    assert.equal(res.primaryColor, 'Black');
    assert.equal(res.brand, 'Samsung');
    assert.equal(res.mode, 'mock');
    assert.ok(res.confidence > 0);
  });

  it('Description Analysis Agent extracts keywords and 64-dim embedding', async () => {
    const { analysis, embedding } = await runDescriptionAnalysisAgent(
      'test-itm-2',
      'Black Samsung smartphone',
      'Electronics',
      'Cracked screen near the college library',
      'Golden retriever wallpaper'
    );
    assert.ok(analysis.keywords.includes('samsung'));
    assert.equal(embedding.length, 64);
  });

  it('Ownership Verification Agent generates non-revealing questions', async () => {
    const match: MatchRecord = {
      id: 'mtc-test',
      lost_item_id: 'itm-lost-1',
      found_item_id: 'itm-found-1',
      image_score: 92,
      description_score: 95,
      category_visual_score: 94,
      time_score: 93,
      location_score: 97,
      overall_confidence: 94,
      distance_meters: 34,
      time_diff_hours: 1.5,
      ai_comparison: 'Test',
      recommended_action: 'Verify',
      ai_mode: 'mock',
      status: 'pending',
      created_at: new Date().toISOString(),
    };
    const lostItem: ItemReport = {
      id: 'itm-lost-1',
      user_id: 'usr-maya',
      type: 'lost',
      title: 'Black Samsung smartphone',
      category: 'Electronics',
      description: 'Cracked screen near library',
      private_details: 'Golden retriever wallpaper and MC sticker',
      images: [],
      location_name: 'Main College Library',
      latitude: 37.8719,
      longitude: -122.2595,
      occurred_at: new Date().toISOString(),
      status: 'matched',
      ai_mode: 'mock',
      ai_image_analysis: null,
      ai_text_analysis: null,
      embedding: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    const foundItem: ItemReport = { ...lostItem, id: 'itm-found-1', type: 'found', user_id: 'usr-alex' };

    const questions = await generateVerificationQuestions(match, lostItem, foundItem);
    assert.equal(questions.length, 3);
    for (const q of questions) {
      assert.ok(!q.question.toLowerCase().includes('golden retriever'), 'Question must not leak private details');
    }

    const passEval = await evaluateVerificationAnswers(match, lostItem, foundItem, questions, {
      q1: 'Golden retriever wallpaper on lockscreen and MC sticker inside case',
      q2: 'Main College Library 2nd floor around 2pm',
      q3: 'Cracked bottom-left screen',
    });
    assert.equal(passEval.passed, true);
    assert.ok(passEval.confidenceScore >= 75);

    const failEval = await evaluateVerificationAnswers(match, lostItem, foundItem, questions, {
      q1: 'I do not remember',
      q2: 'Somewhere',
      q3: 'None',
    });
    assert.equal(failEval.passed, false);
    assert.ok(failEval.confidenceScore < 75);
  });
});
