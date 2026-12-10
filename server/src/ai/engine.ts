import { GoogleGenAI } from '@google/genai';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db } from '../db.js';
import { getSupabase, isSupabaseEnabled } from '../supabase.js';
import { store } from '../store.js';
import type {
  AgentLogRecord,
  AiMode,
  ImageAnalysisResult,
  ItemReport,
  MatchRecord,
  TextAnalysisResult,
  VerificationQuestion,
} from '../types.js';

const UPLOADS_DIR = path.resolve(process.env.VERCEL ? '/tmp' : process.cwd(), 'uploads');

export function getAiMode(): AiMode {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key && key.length > 10 ? 'gemini' : 'mock';
}

function extractInteractionText(res: unknown): string {
  const r = res as { output_text?: string; outputs?: Array<{ text?: string; type?: string }> };
  if (r.output_text) return r.output_text;
  if (Array.isArray(r.outputs)) {
    const texts = r.outputs.map((o) => o.text).filter(Boolean);
    if (texts.length > 0) return texts.join('');
  }
  return '{}';
}

function getClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key.length <= 10) return null;
  return new GoogleGenAI({ apiKey: key });
}

export function logAgentExecution(entry: Omit<AgentLogRecord, 'id' | 'created_at'>): AgentLogRecord {
  const record: AgentLogRecord = {
    id: `log-${crypto.randomUUID().slice(0, 8)}`,
    created_at: new Date().toISOString(),
    ...entry,
  };
  store.insertAgentLog(entry).catch((err) => console.error('Agent log error:', err));
  return record;
}

// ---------- Geo & Math Helpers ----------

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function tokenize(text: string): string[] {
  const stop = new Set([
    'the', 'a', 'an', 'and', 'or', 'of', 'in', 'on', 'at', 'near', 'with', 'to', 'for', 'is', 'was', 'it', 'my',
  ]);
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !stop.has(w));
}

function buildDeterministicEmbedding(text: string, dims = 64): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = tokenize(text);
  for (const tok of tokens) {
    // Expand synonyms for realistic semantic clustering in mock mode
    const expanded = [tok];
    if (['cracked', 'damaged', 'broken', 'shattered', 'scratched'].includes(tok)) expanded.push('damage_feature');
    if (['smartphone', 'phone', 'mobile', 'samsung', 'iphone', 'galaxy'].includes(tok)) expanded.push('phone_device');
    if (['library', 'entrance', 'study', 'hall'].includes(tok)) expanded.push('campus_building');
    if (['black', 'dark', 'charcoal'].includes(tok)) expanded.push('dark_color');
    if (['earbuds', 'airpods', 'headphones'].includes(tok)) expanded.push('audio_device');
    if (['wallet', 'bifold', 'leather', 'card'].includes(tok)) expanded.push('wallet_item');

    for (const term of expanded) {
      const hash = crypto.createHash('sha256').update(term).digest();
      const idx = hash[0] % dims;
      const sign = hash[1] % 2 === 0 ? 1 : -1;
      vec[idx] += sign * 1.0;
    }
  }
  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
  return vec.map((v) => Number((v / norm).toFixed(5)));
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return Math.max(0, Math.min(1, dot / (Math.sqrt(na) * Math.sqrt(nb))));
}

function tokenJaccardAndOverlap(a: string, b: string): number {
  const ta = new Set(tokenize(a));
  const tb = new Set(tokenize(b));
  if (ta.size === 0 || tb.size === 0) return 0;
  let intersection = 0;
  for (const t of ta) {
    if (tb.has(t)) intersection++;
  }
  const union = new Set([...ta, ...tb]).size;
  return union === 0 ? 0 : intersection / union;
}

// ---------- Agent 1: Image Analysis Agent ----------

export async function runImageAnalysisAgent(
  itemId: string,
  imagePaths: string[],
  title: string,
  category: string
): Promise<ImageAnalysisResult> {
  const start = Date.now();
  const client = getClient();
  const primaryImage = imagePaths[0];

  if (client && primaryImage) {
    try {
      const filename = path.basename(primaryImage);
      const absPath = path.join(UPLOADS_DIR, filename);
      if (fs.existsSync(absPath)) {
        const bytes = fs.readFileSync(absPath);
        const ext = path.extname(filename).toLowerCase();
        const mimeType =
          ext === '.png'
            ? 'image/png'
            : ext === '.webp'
            ? 'image/webp'
            : ext === '.svg'
            ? 'image/svg+xml'
            : 'image/jpeg';

        // Gemini vision supports raster images; skip SVG rasterization if svg
        if (mimeType !== 'image/svg+xml') {
          const response = await client.interactions.create({
            model: 'gemini-3.8-flash',
            input: [
              {
                type: 'text',
                text: `Analyze this lost/found item image (reported title: "${title}", category: "${category}"). Extract objectType, primaryColor, brand (or "Unknown"), condition, visibleCharacteristics (array of short phrases), confidence (0-100), and a 1-sentence summary.`,
              },
              {
                type: 'image',
                data: bytes.toString('base64'),
                mime_type: mimeType,
              },
            ],
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: {
                type: 'object',
                properties: {
                  objectType: { type: 'string' },
                  primaryColor: { type: 'string' },
                  brand: { type: 'string' },
                  condition: { type: 'string' },
                  visibleCharacteristics: { type: 'array', items: { type: 'string' } },
                  confidence: { type: 'number' },
                  summary: { type: 'string' },
                },
                required: ['objectType', 'primaryColor', 'brand', 'condition', 'visibleCharacteristics', 'confidence', 'summary'],
              },
            },
          });

          const parsed = JSON.parse(extractInteractionText(response));
          const result: ImageAnalysisResult = {
            objectType: parsed.objectType || category,
            primaryColor: parsed.primaryColor || 'Unspecified',
            brand: parsed.brand || 'Unknown',
            condition: parsed.condition || 'Used',
            visibleCharacteristics: Array.isArray(parsed.visibleCharacteristics) ? parsed.visibleCharacteristics : [],
            confidence: Number(parsed.confidence) || 88,
            mode: 'gemini',
            summary: parsed.summary || `Analyzed ${title} via Gemini Vision.`,
          };

          logAgentExecution({
            agent_name: 'Image Analysis Agent',
            action: 'Analyze Uploaded Image (Gemini 3.8 Flash)',
            status: 'completed',
            ai_mode: 'gemini',
            duration_ms: Date.now() - start,
            related_item_id: itemId,
            related_match_id: null,
            input_summary: `Image ${filename} (${mimeType})`,
            decision_summary: `${result.objectType} (${result.primaryColor}, ${result.brand}) — ${result.confidence}% confidence`,
          });

          return result;
        }
      }
    } catch (err) {
      logAgentExecution({
        agent_name: 'Image Analysis Agent',
        action: 'Gemini Vision Fallback to Mock',
        status: 'error',
        ai_mode: 'mock',
        duration_ms: Date.now() - start,
        related_item_id: itemId,
        related_match_id: null,
        input_summary: `Image ${primaryImage}`,
        decision_summary: `Gemini API call failed (${(err as Error).message}); used Mock heuristic fallback.`,
      });
    }
  }

  // Clearly labelled Mock / Heuristic Image Analysis
  const tokens = tokenize(title);
  const colors = ['black', 'white', 'blue', 'navy', 'brown', 'silver', 'grey', 'charcoal', 'red', 'green'];
  const brands = ['samsung', 'apple', 'iphone', 'airpods', 'sony', 'dell', 'lenovo', 'hydro', 'anker'];
  const detectedColor = tokens.find((t) => colors.includes(t)) || 'Dark / Neutral';
  const detectedBrand = tokens.find((t) => brands.includes(t)) || 'Unbranded / Unknown';
  const hasDamage = tokens.some((t) => ['cracked', 'damaged', 'broken', 'scratched', 'dent'].includes(t));

  const result: ImageAnalysisResult = {
    objectType: category === 'Electronics' && title.toLowerCase().includes('phone') ? 'Smartphone' : category,
    primaryColor: detectedColor.charAt(0).toUpperCase() + detectedColor.slice(1),
    brand: detectedBrand.charAt(0).toUpperCase() + detectedBrand.slice(1),
    condition: hasDamage ? 'Visible wear / damage' : 'Normal condition',
    visibleCharacteristics: [
      `${detectedColor} exterior`,
      hasDamage ? 'surface damage' : 'intact casing',
      primaryImage ? 'image uploaded' : 'no image provided',
    ],
    confidence: primaryImage ? 89 : 65,
    mode: 'mock',
    summary: `[MOCK AI] Heuristic visual profile extracted for "${title}" (${detectedColor}, ${hasDamage ? 'damaged' : 'intact'}).`,
  };

  logAgentExecution({
    agent_name: 'Image Analysis Agent',
    action: 'Analyze Uploaded Image (Mock Heuristic)',
    status: 'completed',
    ai_mode: 'mock',
    duration_ms: Date.now() - start,
    related_item_id: itemId,
    related_match_id: null,
    input_summary: primaryImage ? `Image ${path.basename(primaryImage)}` : 'No image attached',
    decision_summary: `[MOCK] ${result.objectType} • Color: ${result.primaryColor} • Condition: ${result.condition}`,
  });

  return result;
}

// ---------- Agent 2: Description Analysis Agent ----------

export async function runDescriptionAnalysisAgent(
  itemId: string,
  title: string,
  category: string,
  description: string,
  privateDetails: string
): Promise<{ analysis: TextAnalysisResult; embedding: number[] }> {
  const start = Date.now();
  const client = getClient();
  const combinedPublic = `${title}. ${description}. Category: ${category}`;

  if (client) {
    try {
      const [interactionRes, embedRes] = await Promise.all([
        client.interactions.create({
          model: 'gemini-3.8-flash',
          input: `Extract structured lost/found metadata from this report.
Title: ${title}
Category: ${category}
Public Description: ${description}
Private Owner Details: ${privateDetails || 'None'}
Return JSON with: category, brand, color, keywords (array), distinguishingFeatures (array), verificationClues (array derived from private details), summary.`,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                category: { type: 'string' },
                brand: { type: 'string' },
                color: { type: 'string' },
                keywords: { type: 'array', items: { type: 'string' } },
                distinguishingFeatures: { type: 'array', items: { type: 'string' } },
                verificationClues: { type: 'array', items: { type: 'string' } },
                summary: { type: 'string' },
              },
              required: ['category', 'brand', 'color', 'keywords', 'distinguishingFeatures', 'verificationClues', 'summary'],
            },
          },
        }),
        client.models.embedContent({
          model: 'gemini-embedding-2',
          contents: combinedPublic,
        }),
      ]);

      const parsed = JSON.parse(extractInteractionText(interactionRes));
      const embedding = embedRes.embeddings?.[0]?.values || buildDeterministicEmbedding(combinedPublic);

      const analysis: TextAnalysisResult = {
        category: parsed.category || category,
        brand: parsed.brand || 'Unknown',
        color: parsed.color || 'Unspecified',
        keywords: Array.isArray(parsed.keywords) ? parsed.keywords : tokenize(combinedPublic),
        distinguishingFeatures: Array.isArray(parsed.distinguishingFeatures) ? parsed.distinguishingFeatures : [],
        verificationClues: Array.isArray(parsed.verificationClues) ? parsed.verificationClues : [],
        mode: 'gemini',
        summary: parsed.summary || description,
      };

      logAgentExecution({
        agent_name: 'Description Analysis Agent',
        action: 'Semantic Extraction & Embedding (Gemini)',
        status: 'completed',
        ai_mode: 'gemini',
        duration_ms: Date.now() - start,
        related_item_id: itemId,
        related_match_id: null,
        input_summary: `"${title}" (${description.slice(0, 60)}...)`,
        decision_summary: `Extracted ${analysis.keywords.length} keywords, ${analysis.verificationClues.length} private clues, ${embedding.length}-dim embedding`,
      });

      return { analysis, embedding };
    } catch (err) {
      logAgentExecution({
        agent_name: 'Description Analysis Agent',
        action: 'Gemini Semantic Fallback to Mock',
        status: 'error',
        ai_mode: 'mock',
        duration_ms: Date.now() - start,
        related_item_id: itemId,
        related_match_id: null,
        input_summary: `"${title}"`,
        decision_summary: `Gemini API error (${(err as Error).message}); fell back to Mock NLP.`,
      });
    }
  }

  // Mock / Heuristic NLP
  const tokens = tokenize(`${title} ${description}`);
  const privateTokens = tokenize(privateDetails);
  const colors = ['black', 'white', 'blue', 'navy', 'brown', 'silver', 'grey', 'charcoal', 'red', 'green'];
  const brands = ['samsung', 'apple', 'airpods', 'sony', 'dell', 'lenovo', 'hydro', 'anker'];

  const analysis: TextAnalysisResult = {
    category,
    brand: tokens.find((t) => brands.includes(t)) || 'Unknown',
    color: tokens.find((t) => colors.includes(t)) || 'Unspecified',
    keywords: Array.from(new Set(tokens)).slice(0, 12),
    distinguishingFeatures: tokens.filter((t) => ['cracked', 'damaged', 'scratched', 'dent', 'sticker', 'case', 'engraved'].includes(t)),
    verificationClues: privateTokens.slice(0, 8),
    mode: 'mock',
    summary: `[MOCK AI] Extracted ${tokens.length} semantic tokens for ${category} item.`,
  };

  const embedding = buildDeterministicEmbedding(combinedPublic);

  logAgentExecution({
    agent_name: 'Description Analysis Agent',
    action: 'Semantic Extraction & Embedding (Mock NLP)',
    status: 'completed',
    ai_mode: 'mock',
    duration_ms: Date.now() - start,
    related_item_id: itemId,
    related_match_id: null,
    input_summary: `"${title}"`,
    decision_summary: `[MOCK] Extracted ${analysis.keywords.length} keywords & 64-dim semantic vector`,
  });

  return { analysis, embedding };
}

// ---------- Agent 3: Matching Agent ----------

export async function runMatchingAgentForItem(newItem: ItemReport): Promise<MatchRecord[]> {
  const start = Date.now();
  const mode = getAiMode();
  const oppositeType = newItem.type === 'lost' ? 'found' : 'lost';

  const candidates = await store.listOpenCandidates(oppositeType, newItem.id);
  const createdMatches: MatchRecord[] = [];

  for (const candidate of candidates) {

    const lost = newItem.type === 'lost' ? newItem : candidate;
    const found = newItem.type === 'found' ? newItem : candidate;

    // 1. Description semantic similarity
    const embA = lost.embedding?.length ? lost.embedding : buildDeterministicEmbedding(`${lost.title} ${lost.description}`);
    const embB = found.embedding?.length ? found.embedding : buildDeterministicEmbedding(`${found.title} ${found.description}`);
    const embSim = cosineSimilarity(embA, embB);
    const lexSim = tokenJaccardAndOverlap(`${lost.title} ${lost.description}`, `${found.title} ${found.description}`);
    const descriptionScore = Math.round(Math.min(99, (embSim * 0.6 + lexSim * 0.4) * 115));

    // 2. Image similarity
    const imgA = lost.ai_image_analysis;
    const imgB = found.ai_image_analysis;
    let imageScore = 55;
    if (imgA && imgB) {
      const colorMatch = imgA.primaryColor.toLowerCase() === imgB.primaryColor.toLowerCase() ? 30 : 8;
      const objMatch =
        imgA.objectType.toLowerCase() === imgB.objectType.toLowerCase() ||
        lost.category === found.category
          ? 40
          : 12;
      const condOverlap = tokenJaccardAndOverlap(imgA.condition + ' ' + imgA.summary, imgB.condition + ' ' + imgB.summary);
      imageScore = Math.round(Math.min(98, colorMatch + objMatch + condOverlap * 35));
    }

    // 3. Category & visual characteristics
    const categoryMatch = lost.category.toLowerCase() === found.category.toLowerCase() ? 75 : 25;
    const visualOverlap = tokenJaccardAndOverlap(
      `${lost.ai_text_analysis?.color || ''} ${lost.ai_text_analysis?.brand || ''} ${lost.title}`,
      `${found.ai_text_analysis?.color || ''} ${found.ai_text_analysis?.brand || ''} ${found.title}`
    );
    const categoryVisualScore = Math.round(Math.min(99, categoryMatch + visualOverlap * 28));

    // 4. Geo distance
    const distanceMeters = haversineMeters(lost.latitude, lost.longitude, found.latitude, found.longitude);
    const locationScore = Math.round(Math.max(10, Math.min(99, 100 - (distanceMeters / 1500) * 90)));

    // 5. Time proximity
    const timeDiffHours = Math.abs(new Date(lost.occurred_at).getTime() - new Date(found.occurred_at).getTime()) / 3600000;
    const timeScore = Math.round(Math.max(15, Math.min(99, 100 - (timeDiffHours / 72) * 80)));

    const overallConfidence = Math.round(
      imageScore * 0.25 +
        descriptionScore * 0.3 +
        categoryVisualScore * 0.2 +
        locationScore * 0.15 +
        timeScore * 0.1
    );

    if (overallConfidence >= 60) {
      const matchId = `mtc-${crypto.randomUUID().slice(0, 8)}`;
      const aiComparison = `${mode === 'gemini' ? '[Gemini AI]' : '[Mock AI]'} Multimodal analysis: ${overallConfidence}% overall confidence. "${lost.title}" vs "${found.title}" (${distanceMeters}m apart, ${timeDiffHours.toFixed(1)}h time delta).`;
      const recommendedAction =
        overallConfidence >= 80
          ? 'High-confidence match — Initiate AI Ownership Verification immediately.'
          : 'Moderate match — Review side-by-side details and ask verification questions.';

      const match: MatchRecord = {
        id: matchId,
        lost_item_id: lost.id,
        found_item_id: found.id,
        image_score: imageScore,
        description_score: descriptionScore,
        category_visual_score: categoryVisualScore,
        time_score: timeScore,
        location_score: locationScore,
        overall_confidence: overallConfidence,
        distance_meters: distanceMeters,
        time_diff_hours: Number(timeDiffHours.toFixed(1)),
        ai_comparison: aiComparison,
        recommended_action: recommendedAction,
        ai_mode: mode,
        status: 'pending',
        created_at: new Date().toISOString(),
      };

      const inserted = await store.createMatch(match);
      if (inserted) {
        await store.updateItemsStatus([lost.id, found.id], 'matched');
        createdMatches.push(match);

        // Agent 5: Notification Agent
        runNotificationAgent(
          lost.user_id,
          'match_found',
          `${overallConfidence}% AI Match Found: ${lost.title}`,
          `Matching Agent identified a potential match near ${found.location_name}. Review in AI Match Center and verify ownership.`,
          '/matches',
          lost.id,
          match.id
        );
      }
    }
  }

  logAgentExecution({
    agent_name: 'Matching Agent',
    action: `Rank Potential Matches (${mode === 'gemini' ? 'Gemini' : 'Mock'})`,
    status: 'completed',
    ai_mode: mode,
    duration_ms: Date.now() - start,
    related_item_id: newItem.id,
    related_match_id: createdMatches[0]?.id || null,
    input_summary: `Scanned ${candidates.length} ${oppositeType} reports against ${newItem.id}`,
    decision_summary:
      createdMatches.length > 0
        ? `Identified ${createdMatches.length} potential match(es); top confidence ${Math.max(...createdMatches.map((m) => m.overall_confidence))}%`
        : 'No candidates exceeded 60% confidence threshold yet.',
  });

  return createdMatches;
}

// ---------- Agent 4: Ownership Verification Agent ----------

export async function generateVerificationQuestions(
  match: MatchRecord,
  lostItem: ItemReport,
  foundItem: ItemReport
): Promise<VerificationQuestion[]> {
  const start = Date.now();
  const client = getClient();

  if (client) {
    try {
      const response = await client.interactions.create({
        model: 'gemini-3.8-flash',
        input: `You are an Ownership Verification Agent for a Lost & Found platform.
Generate 3 concise, non-revealing verification questions to ask the claimant of a lost "${lostItem.title}".
CRITICAL: Do NOT reveal the secret details in the questions! Ask the claimant to state them.
Found item private details: "${foundItem.private_details || foundItem.description}"
Lost item private details: "${lostItem.private_details || lostItem.description}"
Return JSON array of objects with { id, question }.`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                question: { type: 'string' },
              },
              required: ['id', 'question'],
            },
          },
        },
      });
      const parsed = JSON.parse(extractInteractionText(response)) as VerificationQuestion[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        logAgentExecution({
          agent_name: 'Ownership Verification Agent',
          action: 'Generate Verification Questions (Gemini)',
          status: 'completed',
          ai_mode: 'gemini',
          duration_ms: Date.now() - start,
          related_item_id: lostItem.id,
          related_match_id: match.id,
          input_summary: `Match ${match.id} (${match.overall_confidence}%)`,
          decision_summary: `Generated ${parsed.length} non-revealing ownership questions`,
        });
        return parsed.slice(0, 3);
      }
    } catch {
      // Fallback to mock below
    }
  }

  const questions: VerificationQuestion[] = [
    {
      id: 'q1',
      question: `Describe any hidden or unique identifying mark, sticker, wallpaper, or contents inside/on the ${lostItem.title} that was NOT listed publicly.`,
    },
    {
      id: 'q2',
      question: `Where exactly near "${lostItem.location_name}" did you last have the item, and around what time?`,
    },
    {
      id: 'q3',
      question: `Mention any specific damage, serial/pass digits, or accessory brand associated with this ${lostItem.category.toLowerCase()} item.`,
    },
  ];

  logAgentExecution({
    agent_name: 'Ownership Verification Agent',
    action: 'Generate Verification Questions (Mock)',
    status: 'completed',
    ai_mode: 'mock',
    duration_ms: Date.now() - start,
    related_item_id: lostItem.id,
    related_match_id: match.id,
    input_summary: `Match ${match.id} (${match.overall_confidence}%)`,
    decision_summary: `[MOCK] Generated 3 non-revealing ownership verification questions`,
  });

  return questions;
}

export async function evaluateVerificationAnswers(
  match: MatchRecord,
  lostItem: ItemReport,
  foundItem: ItemReport,
  questions: VerificationQuestion[],
  answers: Record<string, string>
): Promise<{ confidenceScore: number; passed: boolean; summary: string; mode: AiMode }> {
  const start = Date.now();
  const client = getClient();
  const groundTruth = `${lostItem.private_details} | ${foundItem.private_details} | ${lostItem.location_name} | ${lostItem.description}`;
  const answerText = questions.map((q) => `Q: ${q.question}\nA: ${answers[q.id] || ''}`).join('\n');

  if (client) {
    try {
      const response = await client.interactions.create({
        model: 'gemini-3.8-flash',
        input: `Evaluate whether the claimant's answers prove ownership.
Ground Truth (Hidden Details): ${groundTruth}
Claimant Q&A:
${answerText}
Return JSON { confidenceScore (0-100), passed (boolean, true if >= 75), summary (1-2 sentences explaining decision) }.`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              confidenceScore: { type: 'number' },
              passed: { type: 'boolean' },
              summary: { type: 'string' },
            },
            required: ['confidenceScore', 'passed', 'summary'],
          },
        },
      });
      const parsed = JSON.parse(extractInteractionText(response));
      const score = Math.round(Number(parsed.confidenceScore) || 0);
      const passed = Boolean(parsed.passed ?? score >= 75);

      logAgentExecution({
        agent_name: 'Ownership Verification Agent',
        action: 'Evaluate Claimant Answers (Gemini)',
        status: 'completed',
        ai_mode: 'gemini',
        duration_ms: Date.now() - start,
        related_item_id: lostItem.id,
        related_match_id: match.id,
        input_summary: `${questions.length} answers submitted`,
        decision_summary: `Score ${score}% — ${passed ? 'PASSED (triggering Recovery Agent)' : 'FLAGGED for Admin Review'}`,
      });

      return { confidenceScore: score, passed, summary: parsed.summary || 'Evaluated via Gemini.', mode: 'gemini' };
    } catch {
      // Fallback to mock
    }
  }

  // Mock evaluation: compare claimant answers against ground truth tokens
  const combinedAnswers = Object.values(answers).join(' ');
  const gtTokens = new Set(tokenize(`${lostItem.private_details} ${foundItem.private_details}`));
  const ansTokens = tokenize(combinedAnswers);

  let hits = 0;
  for (const tok of ansTokens) {
    if (gtTokens.has(tok)) hits++;
  }

  const ratio = gtTokens.size > 0 ? hits / Math.min(gtTokens.size, 6) : 0.5;
  const lengthBonus = combinedAnswers.trim().length > 25 ? 25 : 5;
  const confidenceScore = Math.round(Math.min(97, Math.max(22, ratio * 75 + lengthBonus)));
  const passed = confidenceScore >= 75;

  const summary = passed
    ? `[MOCK AI] Verification passed (${confidenceScore}%): Claimant's answers matched ${hits} key private identifying details.`
    : `[MOCK AI] Uncertain or insufficient match (${confidenceScore}%): Escalated to Administrator for manual review.`;

  logAgentExecution({
    agent_name: 'Ownership Verification Agent',
    action: 'Evaluate Claimant Answers (Mock)',
    status: 'completed',
    ai_mode: 'mock',
    duration_ms: Date.now() - start,
    related_item_id: lostItem.id,
    related_match_id: match.id,
    input_summary: `${questions.length} answers (${hits} private token hits)`,
    decision_summary: `[MOCK] Score ${confidenceScore}% — ${passed ? 'PASSED' : 'FLAGGED for Admin Review'}`,
  });

  return { confidenceScore, passed, summary, mode: 'mock' };
}

// ---------- Agent 5: Notification Agent ----------

export function runNotificationAgent(
  userId: string,
  type: 'match_found' | 'verification_required' | 'verification_passed' | 'admin_review' | 'recovery_update',
  title: string,
  message: string,
  link: string,
  relatedItemId: string | null = null,
  relatedMatchId: string | null = null
) {
  const start = Date.now();
  store.insertNotification({ user_id: userId, type, title, message, link }).catch((e) => console.error('Notif error:', e));

  logAgentExecution({
    agent_name: 'Notification Agent',
    action: `Send ${type} Notification`,
    status: 'completed',
    ai_mode: getAiMode(),
    duration_ms: Date.now() - start,
    related_item_id: relatedItemId,
    related_match_id: relatedMatchId,
    input_summary: `Recipient ${userId}: "${title}"`,
    decision_summary: `Delivered in-app notification`,
  });
}

// ---------- Agent 6: Recovery Coordination Agent ----------

export function runRecoveryCoordinationAgent(
  match: MatchRecord,
  verificationId: string,
  lostItem: ItemReport,
  foundItem: ItemReport
) {
  const start = Date.now();
  const recId = `rec-${crypto.randomUUID().slice(0, 8)}`;
  const pickupCode = `REC-${Math.floor(1000 + Math.random() * 9000)}`;
  const suggestedLocation = foundItem.storage_location
    ? `${foundItem.storage_location} (Verified Safe Handover Point)`
    : `Campus Security Central Desk — Near ${foundItem.location_name}`;

  const initialMsg = [
    {
      id: `msg-${crypto.randomUUID().slice(0, 6)}`,
      sender_id: 'system',
      sender_name: 'Recovery Coordination Agent',
      sender_role: 'ai',
      text: `Ownership verified! Please coordinate handover at: ${suggestedLocation}. Present pickup code ${pickupCode} and a valid ID.`,
      created_at: new Date().toISOString(),
    },
  ];

  const now = new Date().toISOString();
  if (isSupabaseEnabled()) {
    const sb = getSupabase();
    sb.from('recoveries')
      .insert({
        id: recId,
        match_id: match.id,
        verification_id: verificationId,
        lost_item_id: lostItem.id,
        found_item_id: foundItem.id,
        owner_id: lostItem.user_id,
        finder_id: foundItem.user_id,
        suggested_location: suggestedLocation,
        pickup_code: pickupCode,
        scheduled_time: null,
        status: 'coordinating',
        messages: initialMsg,
        confirmed_by: null,
        created_at: now,
        updated_at: now,
      })
      .then(() => sb.from('matches').update({ status: 'verified' }).eq('id', match.id));
    store.updateItemsStatus([lostItem.id, foundItem.id], 'recovery_scheduled').catch(() => {});
  } else {
    db.prepare(
      `INSERT INTO recoveries (
        id, match_id, verification_id, lost_item_id, found_item_id, owner_id, finder_id,
        suggested_location, pickup_code, scheduled_time, status, messages, confirmed_by, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'coordinating', ?, NULL, ?, ?)`
    ).run(
      recId,
      match.id,
      verificationId,
      lostItem.id,
      foundItem.id,
      lostItem.user_id,
      foundItem.user_id,
      suggestedLocation,
      pickupCode,
      JSON.stringify(initialMsg),
      now,
      now
    );

    db.prepare(`UPDATE items SET status = 'recovery_scheduled', updated_at = ? WHERE id IN (?, ?)`).run(
      now,
      lostItem.id,
      foundItem.id
    );
    db.prepare(`UPDATE matches SET status = 'verified' WHERE id = ?`).run(match.id);
  }

  runNotificationAgent(
    lostItem.user_id,
    'verification_passed',
    `Verification Passed! Coordinate Pickup (${pickupCode})`,
    `Your ownership of "${lostItem.title}" is verified. Safe pickup suggested at ${suggestedLocation}.`,
    '/verification',
    lostItem.id,
    match.id
  );

  runNotificationAgent(
    foundItem.user_id,
    'recovery_update',
    `Owner Verified for "${foundItem.title}"`,
    `The owner has been verified. Please coordinate handover at ${suggestedLocation} (Code: ${pickupCode}).`,
    '/verification',
    foundItem.id,
    match.id
  );

  logAgentExecution({
    agent_name: 'Recovery Coordination Agent',
    action: 'Initiate Safe Handover Thread',
    status: 'completed',
    ai_mode: getAiMode(),
    duration_ms: Date.now() - start,
    related_item_id: lostItem.id,
    related_match_id: match.id,
    input_summary: `Match ${match.id} verified`,
    decision_summary: `Created recovery ${recId} at "${suggestedLocation}" with pickup code ${pickupCode}`,
  });

  return recId;
}
