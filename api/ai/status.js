export default function handler(req, res) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  res.status(200).json({
    hasApiKey: Boolean(apiKey),
    model: 'gemini-3.5-flash-lite',
    insightsModel: 'gemini-3.5-flash-lite',
    provider: 'Google Gemini (Vercel Serverless)',
  });
}
