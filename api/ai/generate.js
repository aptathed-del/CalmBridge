import { GoogleGenAI } from '@google/genai';

export default async function handler(req, res) {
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
  const maxOutputTokens = Math.min(Math.max(Number(body.maxOutputTokens) || 350, 50), 800);

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: prompt,
      config: {
        systemInstruction: systemInstruction || undefined,
        maxOutputTokens,
      },
    });

    return res.status(200).json({
      text: response.text ?? '',
      model: 'gemini-3.5-flash-lite',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return res.status(502).json({
      code: 'UPSTREAM_ERROR',
      error: `Gemini API call failed: ${message}`,
    });
  }
}
