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

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');

  let clientAborted = false;
  req.on('close', () => {
    clientAborted = true;
  });

  try {
    const ai = new GoogleGenAI({ apiKey });
    const stream = await ai.models.generateContentStream({
      model: AI_MODEL_CONFIG.chatModel,
      contents: prompt,
      config: {
        systemInstruction: systemInstruction || undefined,
        maxOutputTokens,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      },
    });

    let emittedChars = 0;
    for await (const chunk of stream) {
      if (clientAborted) break;
      const delta = chunk.text ?? '';
      if (delta) {
        emittedChars += delta.length;
        res.write(`data: ${JSON.stringify({ delta })}\n\n`);
      }
    }

    if (!clientAborted) {
      if (emittedChars === 0) {
        res.write(`data: ${JSON.stringify({ error: 'Gemini returned an empty response.' })}\n\n`);
      } else {
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      }
      res.end();
    }
  } catch (err) {
    if (!clientAborted) {
      const message = err instanceof Error ? err.message : String(err);
      res.write(`data: ${JSON.stringify({ error: `Gemini API call failed: ${message}` })}\n\n`);
      res.end();
    }
  }
}
