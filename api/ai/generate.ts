import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { AI_MODEL_CONFIG } from '../../src/backend/aiConfig';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(503).json({
      code: 'NO_API_KEY',
      error: 'No Gemini API key is configured on the server.',
    });
  }

  const body = req.body || {};
  const prompt = typeof body.prompt === 'string' ? body.prompt : '';
  const systemInstruction =
    typeof body.systemInstruction === 'string' ? body.systemInstruction : '';
  const maxOutputTokens = Math.min(
    Math.max(Number(body.maxOutputTokens) || AI_MODEL_CONFIG.maxOutputTokensByLength.medium, 50),
    800
  );

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: AI_MODEL_CONFIG.chatModel,
      contents: prompt,
      config: {
        systemInstruction: systemInstruction || undefined,
        maxOutputTokens,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      },
    });

    return res.status(200).json({
      text: response.text ?? '',
      model: AI_MODEL_CONFIG.chatModel,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return res.status(502).json({
      code: 'UPSTREAM_ERROR',
      error: `Gemini API call failed: ${message}`,
    });
  }
}
