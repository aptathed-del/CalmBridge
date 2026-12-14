import { AI_MODEL_CONFIG } from '../../src/backend/aiConfig';

export default function handler(_req: any, res: any) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  res.status(200).json({
    hasApiKey: Boolean(apiKey),
    model: AI_MODEL_CONFIG.chatModel,
    insightsModel: AI_MODEL_CONFIG.insightsModel,
    provider: AI_MODEL_CONFIG.providerName,
  });
}
