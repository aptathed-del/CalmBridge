/**
 * Express Server for CalmBridge AI.
 * - Keeps GEMINI_API_KEY strictly on the server (never exposed to browser code).
 * - Exposes:
 *     GET  /api/ai/status   -> checks if server API key is configured
 *     POST /api/ai/generate -> fast non-streaming generation (e.g., background Insights JSON)
 *     POST /api/ai/stream   -> SSE streaming generation for real-time Chat replies
 * - Uses fastest free-tier flash-lite model with ThinkingLevel.MINIMAL for low latency.
 * - Mounts Vite dev middleware in development and serves dist/ in production on port 3000.
 */

import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { AI_MODEL_CONFIG } from './src/backend/aiConfig.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);

function getConfiguredApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return key;
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/ai/status', (_req, res) => {
    const apiKey = getConfiguredApiKey();
    res.json({
      hasApiKey: Boolean(apiKey),
      model: AI_MODEL_CONFIG.chatModel,
      insightsModel: AI_MODEL_CONFIG.insightsModel,
      provider: AI_MODEL_CONFIG.providerName,
    });
  });

  app.post('/api/ai/generate', async (req, res) => {
    const apiKey = getConfiguredApiKey();
    if (!apiKey) {
      res.status(503).json({
        code: 'NO_API_KEY',
        error: 'No Gemini API key is configured on the server.',
      });
      return;
    }

    const body = req.body as {
      prompt?: unknown;
      systemInstruction?: unknown;
      maxOutputTokens?: unknown;
      task?: unknown;
      responseMimeType?: unknown;
      responseSchema?: unknown;
    };

    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    const systemInstruction =
      typeof body?.systemInstruction === 'string' ? body.systemInstruction.trim() : '';
    const maxOutputTokens = Math.min(
      Math.max(Number(body?.maxOutputTokens) || 350, 64),
      800
    );
    const model =
      body?.task === 'insights' ? AI_MODEL_CONFIG.insightsModel : AI_MODEL_CONFIG.chatModel;

    if (!prompt) {
      res.status(400).json({
        code: 'INVALID_REQUEST',
        error: 'Prompt text is required.',
      });
      return;
    }

    try {
      const ai = createGeminiClient(apiKey);
      const config: Record<string, unknown> = {
        maxOutputTokens,
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      };
      if (systemInstruction) {
        config.systemInstruction = systemInstruction;
      }
      if (typeof body?.responseMimeType === 'string') {
        config.responseMimeType = body.responseMimeType;
      }
      if (body?.responseSchema && typeof body.responseSchema === 'object') {
        config.responseSchema = body.responseSchema;
      }

      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config,
      });

      const text = response.text?.trim() ?? '';
      if (!text) {
        res.status(502).json({
          code: 'EMPTY_RESPONSE',
          error: 'Gemini returned an empty response.',
        });
        return;
      }

      res.json({
        text,
        model,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown Gemini API error';
      res.status(502).json({
        code: 'UPSTREAM_ERROR',
        error: `Gemini API call failed: ${message}`,
      });
    }
  });

  app.post('/api/ai/stream', async (req, res) => {
    const apiKey = getConfiguredApiKey();
    if (!apiKey) {
      res.status(503).json({
        code: 'NO_API_KEY',
        error: 'No Gemini API key is configured on the server.',
      });
      return;
    }

    const body = req.body as {
      prompt?: unknown;
      systemInstruction?: unknown;
      maxOutputTokens?: unknown;
    };

    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    const systemInstruction =
      typeof body?.systemInstruction === 'string' ? body.systemInstruction.trim() : '';
    const maxOutputTokens = Math.min(
      Math.max(Number(body?.maxOutputTokens) || AI_MODEL_CONFIG.maxOutputTokensByLength.short, 64),
      800
    );

    if (!prompt) {
      res.status(400).json({
        code: 'INVALID_REQUEST',
        error: 'Prompt text is required.',
      });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let clientAborted = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientAborted = true;
      }
    });

    try {
      const ai = createGeminiClient(apiKey);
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
          res.write(`data: ${JSON.stringify({ error: 'Gemini returned an empty stream.' })}\n\n`);
        } else {
          res.write(`data: ${JSON.stringify({ done: true, model: AI_MODEL_CONFIG.chatModel })}\n\n`);
        }
        res.end();
      }
    } catch (err) {
      if (!clientAborted) {
        const message = err instanceof Error ? err.message : 'Unknown streaming error';
        res.write(`data: ${JSON.stringify({ error: `Gemini stream failed: ${message}` })}\n\n`);
        res.end();
      }
    }
  });

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CalmBridge AI server listening on http://localhost:${PORT}`);
  });
}

startServer();
