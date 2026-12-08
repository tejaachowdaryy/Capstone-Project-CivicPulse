import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);
const RATE_LIMIT_PER_MINUTE = 20;
const RATE_WINDOW_MS = 60 * 1000;
const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BASE64_CHARS = 5_500_000; // ~4 MB raw binary
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/ogg',
  'audio/mp3',
  'audio/mpeg',
  'audio/wav',
  'audio/mp4',
  'audio/aac',
  'audio/flac',
]);
const MAX_AUDIO_BASE64_CHARS = 11_000_000; // ~8 MB raw audio

function normalizeServerAudioMime(rawMime: string): string | null {
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  if (base === 'audio/m4a' || base === 'audio/x-m4a') return 'audio/mp4';
  if (ALLOWED_AUDIO_MIMES.has(base)) return base;
  return null;
}

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Production security headers (iframe-compatible: intentionally omits X-Frame-Options)
// microphone=(self) enables citizen voice grievance dictation on this origin
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=()');
  next();
});

app.use(express.json({ limit: '12mb' }));

// Sliding-window in-memory rate limiter for /api/ai/* routes
const rateHits = new Map<string, number[]>();

function triageRateLimiter(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const timestamps = (rateHits.get(clientIp) ?? []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (timestamps.length >= RATE_LIMIT_PER_MINUTE) {
    res.setHeader('Retry-After', '60');
    res.status(429).json({
      error: 'Too many requests from this address. Please wait a minute and try again.',
    });
    return;
  }
  timestamps.push(now);
  rateHits.set(clientIp, timestamps);
  next();
}

function getGeminiClient(apiVersion?: 'v1' | 'v1beta'): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

app.get('/api/health', (_req, res) => {
  const aiReady = Boolean(getGeminiClient());
  res.json({
    ok: true,
    serviceName: 'CivicPulse',
    aiConfigured: aiReady,
    audioTranscriptionEnabled: aiReady,
    pincodeLookupEnabled: true,
    rateLimitPerMinute: RATE_LIMIT_PER_MINUTE,
    securityHeadersEnabled: true,
    environment: process.env.NODE_ENV || 'development',
    checkedAt: new Date().toISOString(),
  });
});

// Official Indian Postal PIN Code Lookup Proxy (strictly validated 6-digit PIN)
const PINCODE_REGEX = /^[1-9][0-9]{5}$/;

app.get('/api/location/pincode/:pincode', triageRateLimiter, async (req, res) => {
  const rawPin = typeof req.params.pincode === 'string' ? req.params.pincode.trim() : '';
  if (!PINCODE_REGEX.test(rawPin)) {
    res.status(400).json({
      ok: false,
      error: 'Please enter a valid 6-digit Indian Postal PIN Code (e.g., 520010).',
    });
    return;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3500);

  try {
    const upstream = await fetch(`https://api.postalpincode.in/pincode/${rawPin}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!upstream.ok) {
      res.json({ ok: false, pincode: rawPin, source: 'fallback' });
      return;
    }
    const payload = (await upstream.json()) as Array<{
      Status?: string;
      PostOffice?: Array<{
        Name?: string;
        Block?: string;
        Division?: string;
        District?: string;
        State?: string;
        Pincode?: string;
      }> | null;
    }>;

    const first = Array.isArray(payload) ? payload[0] : null;
    if (first?.Status === 'Success' && Array.isArray(first.PostOffice) && first.PostOffice.length > 0) {
      const offices = first.PostOffice.slice(0, 30).map((po) => ({
        Name: String(po.Name || '').slice(0, 80),
        Block: String(po.Block || '').slice(0, 80),
        Division: String(po.Division || '').slice(0, 80),
        District: String(po.District || '').slice(0, 80),
        State: String(po.State || '').slice(0, 60),
        Pincode: rawPin,
      }));
      res.json({
        ok: true,
        pincode: rawPin,
        source: 'india_post',
        offices,
      });
      return;
    }

    res.json({ ok: false, pincode: rawPin, source: 'not_found' });
  } catch {
    res.json({ ok: false, pincode: rawPin, source: 'fallback' });
  } finally {
    clearTimeout(timeoutId);
  }
});

app.post('/api/ai/transcribe', triageRateLimiter, async (req, res) => {
  try {
    const { audioBase64, audioMimeType, language } = req.body ?? {};
    if (
      typeof audioBase64 !== 'string' ||
      audioBase64.trim().length < 16 ||
      audioBase64.length > MAX_AUDIO_BASE64_CHARS ||
      typeof audioMimeType !== 'string'
    ) {
      res.status(400).json({
        error: 'A valid audio recording or file under 8 MB is required for transcription.',
      });
      return;
    }

    const normalizedMime = normalizeServerAudioMime(audioMimeType);
    if (!normalizedMime) {
      res.status(400).json({
        error: 'Unsupported audio format. Please record audio or upload WebM, MP3, WAV, OGG, M4A, AAC, or FLAC.',
      });
      return;
    }

    // @google/genai >= 3.0 defaults to v1; gemini-3.5-transcribe requires v1beta
    const transcribeAi = getGeminiClient('v1beta');
    if (!transcribeAi) {
      res.status(503).json({
        error:
          'Audio transcription service is not configured with an active GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const languageHint =
      language === 'te'
        ? 'The speaker is likely speaking Telugu (తెలుగు) or mixed Telugu-English. Transcribe accurately in the spoken language (using Telugu script for Telugu speech and English for English speech).'
        : 'The speaker is likely speaking English or Telugu. Transcribe accurately in the spoken language.';

    const prompt = `Transcribe this civic grievance voice recording accurately into clean plain text. ${languageHint} Preserve street names, ward numbers, landmarks, and issue details accurately. Return only the transcribed text without timestamps, bullet points, or extra commentary.`;

    const contents = {
      parts: [
        {
          inlineData: {
            mimeType: normalizedMime,
            data: audioBase64.trim(),
          },
        },
        { text: prompt },
      ],
    };

    const transcribeModels = ['gemini-3.5-transcribe', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
    let usedModel = transcribeModels[0];
    let response;
    let lastErr: unknown = null;

    for (const candidateModel of transcribeModels) {
      usedModel = candidateModel;
      try {
        response = await transcribeAi.models.generateContent({
          model: candidateModel,
          contents,
        });
        break;
      } catch (err) {
        lastErr = err;
        const errMsg = err instanceof Error ? err.message : String(err);
        const retryable =
          errMsg.includes('NOT_FOUND') ||
          errMsg.includes('404') ||
          errMsg.includes('503') ||
          errMsg.includes('UNAVAILABLE') ||
          errMsg.includes('429') ||
          errMsg.includes('RESOURCE_EXHAUSTED');
        if (!retryable) {
          throw err;
        }
      }
    }

    if (!response) {
      throw lastErr instanceof Error ? lastErr : new Error('All transcription models temporarily unavailable.');
    }

    const transcript = (response.text ?? '').trim();
    if (!transcript) {
      res.status(502).json({
        error: 'No clear speech was detected in the audio recording. Please try speaking closer to the microphone.',
      });
      return;
    }

    res.json({
      transcript,
      language: language === 'te' ? 'te' : 'en',
      model: usedModel,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected transcription error';
    console.error('[CivicPulse Audio Transcribe Error]', message);
    res.status(500).json({ error: 'Unable to transcribe audio at this time. Please try again.' });
  }
});

function runDeterministicBilingualTriage(title: string, description: string) {
  const combined = `${title} ${description}`.toLowerCase();

  let category: 'Road' | 'Water' | 'Sanitation' | 'Waste' = 'Road';
  let department = 'Roads & Buildings';
  if (/(water|pipe|tap|drinking|borewell|tank|నీరు|నీటి|పైపు|తాగునీరు)/i.test(combined)) {
    category = 'Water';
    department = 'Water Supply';
  } else if (/(sewage|drain|gutter|sanitation|manhole|stagnant|మురుగు|డ్రైనేజ్|కాలువ|మ్యాన్‌హోల్)/i.test(combined)) {
    category = 'Sanitation';
    department = 'Sanitation';
  } else if (/(garbage|waste|trash|dump|bin|rubbish|చెత్త|వ్యర్థాలు|డంపింగ్)/i.test(combined)) {
    category = 'Waste';
    department = 'Solid Waste Management';
  } else if (/(road|pothole|street|bridge|asphalt|footpath|streetlight|రోడ్డు|గుంత|వీధి)/i.test(combined)) {
    category = 'Road';
    department = 'Roads & Buildings';
  }

  const safetyHazard =
    /(burst|flood|contaminat|school|hospital|accident|collapse|open manhole|electric|hazard|child|danger|పగిలింది|ప్రమాదం|మునిగింది|పాఠశాల)/i.test(
      combined
    );
  const criticalSignal =
    /(burst|collapse|open manhole|sewage contamination|electrocution|life|major flood|emergency|పగిలింది|కూలిపోయింది)/i.test(
      combined
    );
  const highSignal =
    safetyHazard || /(leak|overflow|broken|blocked|severe|days|urgent|లీక్|పొంగి|అత్యవసర)/i.test(combined);

  const severity: 'Low' | 'Medium' | 'High' | 'Critical' = criticalSignal
    ? 'Critical'
    : highSignal
      ? 'High'
      : 'Medium';

  const teluguDeptMap: Record<string, string> = {
    'Water Supply': 'నీటి సరఫరా విభాగం',
    'Roads & Buildings': 'రోడ్లు & భవనాల విభాగం',
    Sanitation: 'పారిశుద్ధ్య విభాగం',
    'Solid Waste Management': 'ఘన వ్యర్థాల నిర్వహణ విభాగం',
  };

  return {
    category,
    severity,
    department,
    publicHealthSafetyRisk: safetyHazard,
    explainabilitySummary: `Classified as ${category} (${severity} severity) and routed to ${department} based on reported issue indicators${
      safetyHazard ? ' with active public health/safety risk flagged' : ''
    }. (Deterministic fallback used while AI model experienced temporary high demand.)`,
    teluguSummary: `ఈ ఫిర్యాదును ${teluguDeptMap[department] || department} కు (${severity} తీవ్రత) కేటాయించడం జరిగింది.`,
    suggestedActions: [
      `Dispatch ${department} field inspection team to verify site conditions.`,
      safetyHazard
        ? 'Secure immediate public safety perimeter and isolate hazard.'
        : 'Schedule standard repair crew within configured SLA target.',
    ],
    confidenceLabel: 'Moderate',
    model: 'rule-based-fallback',
    source: 'fallback',
  };
}

app.post('/api/ai/triage', triageRateLimiter, async (req, res) => {
  try {
    const { title, description, locality, language, imageBase64, imageMimeType } = req.body ?? {};
    if (
      typeof title !== 'string' ||
      title.trim().length < 3 ||
      title.trim().length > 180 ||
      typeof description !== 'string' ||
      description.trim().length < 5 ||
      description.trim().length > 3000
    ) {
      res.status(400).json({
        error: 'Title (3–180 chars) and description (5–3000 chars) are required.',
      });
      return;
    }

    if (locality !== undefined && (typeof locality !== 'string' || locality.length > 200)) {
      res.status(400).json({ error: 'Locality must be a string under 200 characters.' });
      return;
    }

    if (imageBase64 !== undefined) {
      if (
        typeof imageBase64 !== 'string' ||
        imageBase64.length > MAX_IMAGE_BASE64_CHARS ||
        typeof imageMimeType !== 'string' ||
        !ALLOWED_IMAGE_MIMES.has(imageMimeType)
      ) {
        res.status(400).json({
          error: 'Attached evidence must be a valid JPEG, PNG, or WebP image under 4 MB.',
        });
        return;
      }
    }

    // @google/genai >= 3.0 defaults to v1; v1beta is required for gemini-4-hydrogen / gemini-3.1-flash-lite & responseSchema
    const ai = getGeminiClient('v1beta');
    if (!ai) {
      res.json(runDeterministicBilingualTriage(title.trim(), description.trim()));
      return;
    }

    const systemInstruction = `You are the CivicPulse triage engine for municipal civic grievance governance in Andhra Pradesh / Telangana (English and Telugu bilingual).
Analyze the citizen complaint (and optional photo) accurately and return strict JSON:
- category: one of "Road", "Water", "Sanitation", "Waste"
- severity: one of "Low", "Medium", "High", "Critical"
  * Use "Critical" ONLY for active public safety hazards, live burst drinking water mains, severe sewage contamination near homes/schools, or dangerous road collapses.
- department: map Road -> "Roads & Buildings", Water -> "Water Supply", Sanitation -> "Sanitation", Waste -> "Solid Waste Management"
- publicHealthSafetyRisk: boolean (true if contamination, stagnant sewage, accident hazard, electrocution/flood risk, or drinking water outage)
- explainabilitySummary: 1-2 crisp, public-safe English sentences explaining why this category, severity, and department were chosen.
- teluguSummary: concise Telugu translation of the triage explanation.
- suggestedActions: 2-3 short operational inspection/remediation steps for field officers.
- confidenceLabel: "High", "Moderate", or "Review Recommended".`;

    const promptText = `Citizen Complaint Submission:
Language: ${language === 'te' ? 'Telugu' : 'English'}
Locality: ${typeof locality === 'string' ? locality.trim() : 'Not specified'}
Title: ${title.trim()}
Description: ${description.trim()}`;

    const parts: Array<Record<string, unknown>> = [{ text: promptText }];
    if (typeof imageBase64 === 'string' && imageBase64.length > 0 && typeof imageMimeType === 'string') {
      parts.unshift({
        inlineData: {
          mimeType: imageMimeType,
          data: imageBase64,
        },
      });
    }

    const triageConfig = {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          category: { type: Type.STRING },
          severity: { type: Type.STRING },
          department: { type: Type.STRING },
          publicHealthSafetyRisk: { type: Type.BOOLEAN },
          explainabilitySummary: { type: Type.STRING },
          teluguSummary: { type: Type.STRING },
          suggestedActions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          confidenceLabel: { type: Type.STRING },
        },
        required: [
          'category',
          'severity',
          'department',
          'publicHealthSafetyRisk',
          'explainabilitySummary',
          'suggestedActions',
          'confidenceLabel',
        ],
      },
    };

    const triageModels = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'];
    let response;
    let usedModel = triageModels[0];
    let lastError: unknown = null;

    for (const candidateModel of triageModels) {
      usedModel = candidateModel;
      try {
        response = await ai.models.generateContent({
          model: candidateModel,
          contents: { parts },
          config: triageConfig,
        });
        break;
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[CivicPulse Triage] Model ${candidateModel} unavailable:`, msg.slice(0, 160));
      }
    }

    if (!response) {
      console.warn('[CivicPulse Triage] Falling back to deterministic bilingual rules:', lastError);
      res.json(runDeterministicBilingualTriage(title.trim(), description.trim()));
      return;
    }

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      res.json(runDeterministicBilingualTriage(title.trim(), description.trim()));
      return;
    }

    const cleanJson = rawText
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();

    const parsed = JSON.parse(cleanJson);
    res.json({
      ...parsed,
      model: usedModel,
      source: 'gemini',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected triage service error';
    console.error('[CivicPulse Triage Error]', message);
    const { title = '', description = '' } = req.body ?? {};
    res.json(runDeterministicBilingualTriage(String(title), String(description)));
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CivicPulse server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
