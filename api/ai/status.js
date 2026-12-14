export default function handler(req, res) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  res.status(200).json({
    hasApiKey: Boolean(apiKey),
    model: 'gemini-2.5-flash',
    insightsModel: 'gemini-2.5-flash',
    provider: 'Google Gemini (Vercel Serverless)',
  });
}
