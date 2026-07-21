// API endpoint to generate recipes using Mistral or Gemini
// Supports fallback from Mistral to Gemini if Mistral fails (e.g., rate limited)
// Rate limiting: 10 requests per minute per IP (in-memory, resets on cold start)

// In-memory rate limiter (simple, resets on cold start)
const rateLimitStore = new Map();
const RATE_LIMIT_MAX = 10; // Max requests per window
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minute

function checkRateLimit(ip) {
  const now = Date.now();
  const record = rateLimitStore.get(ip) || { count: 0, windowStart: now };
  
  // Reset window if expired
  if (now - record.windowStart > RATE_LIMIT_WINDOW_MS) {
    record.count = 0;
    record.windowStart = now;
  }
  
  // Check if limit exceeded
  if (record.count >= RATE_LIMIT_MAX) {
    return { allowed: false, remaining: 0, resetAt: record.windowStart + RATE_LIMIT_WINDOW_MS };
  }
  
  // Increment counter
  record.count += 1;
  rateLimitStore.set(ip, record);
  
  return { 
    allowed: true, 
    remaining: RATE_LIMIT_MAX - record.count,
    resetAt: record.windowStart + RATE_LIMIT_WINDOW_MS 
  };
}

// Mistral recipe generation
async function generateWithMistral(prompt, system, apiKey) {
  const response = await fetch('https://api.mistral.ai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'mistral-small-latest',
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
    }),
  });
  
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    return { 
      success: false, 
      error: error.error?.message || `Mistral API error (${response.status})`,
      status: response.status 
    };
  }
  
  const data = await response.json();
  return { 
    success: true, 
    content: data.choices?.[0]?.message?.content || '' 
  };
}

// Gemini recipe generation
async function generateWithGemini(prompt, system, apiKey) {
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent`,
    {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
        },
      }),
    }
  );
  
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    return { 
      success: false, 
      error: error.error?.message || `Gemini API error (${response.status})`,
      status: response.status 
    };
  }
  
  const data = await response.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('');
  return { 
    success: true, 
    content: text || '' 
  };
}

// Main handler
export default async function handler(req, res) {
  // Only allow POST
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }
  
  // Rate limiting
  const ip = req.headers['x-forwarded-for'] || req.connection.remoteAddress;
  const rateLimit = checkRateLimit(ip);
  
  if (!rateLimit.allowed) {
    return res.status(429).json({
      error: 'Too many requests',
      retryAfter: Math.ceil((rateLimit.resetAt - Date.now()) / 1000)
    });
  }
  
  // Add rate limit headers
  res.setHeader('X-RateLimit-Limit', RATE_LIMIT_MAX);
  res.setHeader('X-RateLimit-Remaining', rateLimit.remaining);
  res.setHeader('X-RateLimit-Reset', Math.ceil(rateLimit.resetAt / 1000));
  
  try {
    const { prompt, system, provider = 'mistral' } = req.body;
    
    if (!prompt) {
      return res.status(400).json({ error: 'Prompt is required' });
    }
    
    // Get API keys from environment variables
    const mistralKey = process.env.MISTRAL_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY;
    
    if (!mistralKey && !geminiKey) {
      return res.status(500).json({ error: 'No API keys configured' });
    }
    
    let result;
    
    // Try Mistral first if requested or if no specific provider
    if (provider === 'mistral' && mistralKey) {
      result = await generateWithMistral(prompt, system, mistralKey);
      
      // Fallback to Gemini if Mistral fails (rate limited, key invalid, etc.)
      if (!result.success && geminiKey) {
        console.log('Mistral failed, falling back to Gemini:', result.error);
        result = await generateWithGemini(prompt, system, geminiKey);
      }
    }
    // Try Gemini directly
    else if (provider === 'gemini' && geminiKey) {
      result = await generateWithGemini(prompt, system, geminiKey);
    }
    // Auto-select based on availability
    else {
      if (mistralKey) {
        result = await generateWithMistral(prompt, system, mistralKey);
        if (!result.success && geminiKey) {
          console.log('Mistral failed, falling back to Gemini:', result.error);
          result = await generateWithGemini(prompt, system, geminiKey);
        }
      } else if (geminiKey) {
        result = await generateWithGemini(prompt, system, geminiKey);
      } else {
        return res.status(500).json({ error: 'No valid API keys available' });
      }
    }
    
    if (!result.success) {
      return res.status(500).json({ error: result.error || 'AI generation failed' });
    }
    
    res.status(200).json({ content: result.content, provider: result.provider || provider });
  } catch (err) {
    console.error('Backend error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}
