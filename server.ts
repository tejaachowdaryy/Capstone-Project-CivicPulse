import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '10mb' }));

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, aiConfigured: Boolean(getGeminiClient()) });
});

app.post('/api/ai/triage', async (req, res) => {
  try {
    const { title, description, locality, language, imageBase64, imageMimeType } = req.body ?? {};
    if (
      typeof title !== 'string' ||
      title.trim().length < 3 ||
      typeof description !== 'string' ||
      description.trim().length < 5
    ) {
      res.status(400).json({ error: 'Title (min 3 chars) and description (min 5 chars) are required.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'Gemini AI service is not configured with an active GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const systemInstruction = `You are the CivicPulse AI triage engine for municipal civic grievance governance in Andhra Pradesh / Telangana (English and Telugu bilingual).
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
Locality: ${typeof locality === 'string' ? locality : 'Not specified'}
Title: ${title.trim()}
Description: ${description.trim()}`;

    const parts: Array<Record<string, unknown>> = [{ text: promptText }];
    if (
      typeof imageBase64 === 'string' &&
      imageBase64.length > 0 &&
      typeof imageMimeType === 'string' &&
      imageMimeType.startsWith('image/')
    ) {
      parts.unshift({
        inlineData: {
          mimeType: imageMimeType,
          data: imageBase64,
        },
      });
    }

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: { parts },
      config: {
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
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      res.status(502).json({ error: 'Gemini AI returned an empty triage response.' });
      return;
    }

    const parsed = JSON.parse(rawText);
    res.json({
      ...parsed,
      source: 'gemini',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected Gemini AI error';
    console.error('[CivicPulse AI Triage Error]', message);
    res.status(500).json({ error: message });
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
    console.log(`CivicPulse AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
