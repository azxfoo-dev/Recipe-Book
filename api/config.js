// Configuration for AI providers
// This can be extended to support more providers in the future

export const PROVIDERS = {
  mistral: {
    label: 'Mistral',
    model: 'mistral-small-latest',
    endpoint: 'https://api.mistral.ai/v1/chat/completions',
    headerKey: 'authorization',
    headerValue: (key) => `Bearer ${key}`,
    responseFormat: { type: 'json_object' },
    responsePath: (data) => data.choices?.[0]?.message?.content || '',
  },
  gemini: {
    label: 'Google Gemini',
    model: 'gemini-2.5-flash',
    endpoint: (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    headerKey: 'x-goog-api-key',
    headerValue: (key) => key,
    responsePath: (data) => data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '',
  },
};

export const RATE_LIMIT_CONFIG = {
  maxRequests: 10,      // Max requests per window
  windowMs: 60 * 1000, // 1 minute window
};
