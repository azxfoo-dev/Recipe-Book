// AI features — supports multiple providers, called directly from the browser.
// Default is Google Gemini because its API key is free (aistudio.google.com).
(function () {
  const PROVIDER_STORAGE = 'recipebook.provider';
  const KEY_STORAGE_PREFIX = 'recipebook.key.';

  const PROVIDERS = {
    gemini: {
      label: 'Google Gemini (free)',
      model: 'gemini-2.5-flash',
      keyUrl: 'https://aistudio.google.com/apikey',
      keyHint: 'AIza…',
    },
    mistral: {
      label: 'Mistral (free tier)',
      model: 'mistral-small-latest',
      keyUrl: 'https://console.mistral.ai/',
      keyHint: 'your Mistral key',
    },
    claude: {
      label: 'Anthropic Claude (paid)',
      model: 'claude-opus-4-8',
      keyUrl: 'https://platform.claude.com/',
      keyHint: 'sk-ant-…',
    },
  };

  const RECIPE_FIELDS = {
    name: 'The recipe title',
    description: '1-2 appetizing sentences about the dish',
    servings: 'e.g. "4 servings"',
    prepTime: 'e.g. "15 min"',
    cookTime: 'e.g. "35 min"',
    ingredients: 'Array of strings — one ingredient per entry, with quantity, e.g. "2 cups flour"',
    steps: 'Array of strings — one instruction per entry, in cooking order',
    tags: 'Array of 2-5 short lowercase tags, e.g. "dinner", "italian", "vegetarian"',
  };

  function getProvider() {
    const p = localStorage.getItem(PROVIDER_STORAGE);
    return PROVIDERS[p] ? p : 'gemini';
  }
  function setProvider(p) {
    if (PROVIDERS[p]) localStorage.setItem(PROVIDER_STORAGE, p);
  }
  function getApiKey(provider = getProvider()) {
    return localStorage.getItem(KEY_STORAGE_PREFIX + provider) || '';
  }
  function setApiKey(key, provider = getProvider()) {
    if (key) localStorage.setItem(KEY_STORAGE_PREFIX + provider, key);
    else localStorage.removeItem(KEY_STORAGE_PREFIX + provider);
  }

  function requireKey() {
    const key = getApiKey();
    if (!key) {
      throw new Error(
        `No API key yet — add your ${PROVIDERS[getProvider()].label.replace(/ \(.*\)/, '')} API key in Settings to use AI features.`
      );
    }
    return key;
  }

  async function readError(res, providerName) {
    const body = await res.json().catch(() => ({}));
    if (res.status === 401 || res.status === 403) {
      return `Your ${providerName} API key was rejected. Check it in Settings.`;
    }
    if (res.status === 429) {
      return `Rate limited by ${providerName} — the free tier allows a few requests per minute. Wait a moment and try again.`;
    }
    return body?.error?.message || body?.message || `${providerName} API error (${res.status}).`;
  }

  function parseRecipeJson(text) {
    // Models occasionally wrap JSON in ``` fences — strip them before parsing.
    const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    const recipe = JSON.parse(cleaned);
    if (!recipe.name || !Array.isArray(recipe.ingredients)) {
      throw new Error('The AI returned an incomplete recipe. Try again.');
    }
    return recipe;
  }

  /* ---------- Google Gemini ---------- */

  const GEMINI_SCHEMA = {
    type: 'OBJECT',
    properties: {
      name: { type: 'STRING', description: RECIPE_FIELDS.name },
      description: { type: 'STRING', description: RECIPE_FIELDS.description },
      servings: { type: 'STRING', description: RECIPE_FIELDS.servings },
      prepTime: { type: 'STRING', description: RECIPE_FIELDS.prepTime },
      cookTime: { type: 'STRING', description: RECIPE_FIELDS.cookTime },
      ingredients: { type: 'ARRAY', items: { type: 'STRING' }, description: RECIPE_FIELDS.ingredients },
      steps: { type: 'ARRAY', items: { type: 'STRING' }, description: RECIPE_FIELDS.steps },
      tags: { type: 'ARRAY', items: { type: 'STRING' }, description: RECIPE_FIELDS.tags },
    },
    required: ['name', 'description', 'servings', 'prepTime', 'cookTime', 'ingredients', 'steps', 'tags'],
  };

  async function geminiRecipe(system, userContent) {
    const key = requireKey();
    let res;
    try {
      res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${PROVIDERS.gemini.model}:generateContent`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts: [{ text: userContent }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              responseSchema: GEMINI_SCHEMA,
            },
          }),
        }
      );
    } catch {
      throw new Error('Could not reach the Gemini API. Check your internet connection.');
    }
    if (!res.ok) {
      // Gemini reports invalid keys as 400 with an API_KEY_INVALID reason.
      const body = await res.json().catch(() => ({}));
      const reason = JSON.stringify(body);
      if (res.status === 400 && reason.includes('API_KEY_INVALID')) {
        throw new Error('Your Gemini API key was rejected. Check it in Settings.');
      }
      throw new Error(await readErrorFromBody(body, res.status, 'Gemini'));
    }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('');
    if (!text) {
      const blocked = data?.promptFeedback?.blockReason;
      throw new Error(blocked ? 'The AI declined this request. Try rephrasing it.' : 'The AI returned no recipe. Try again.');
    }
    return parseRecipeJson(text);
  }

  function readErrorFromBody(body, status, providerName) {
    if (status === 401 || status === 403) return `Your ${providerName} API key was rejected. Check it in Settings.`;
    if (status === 429) return `Rate limited by ${providerName} — the free tier allows a few requests per minute. Wait a moment and try again.`;
    return body?.error?.message || body?.message || `${providerName} API error (${status}).`;
  }

  /* ---------- Mistral ---------- */

  const JSON_FORMAT_INSTRUCTIONS =
    '\n\nRespond with ONLY a JSON object (no markdown, no commentary) with exactly these keys:\n' +
    Object.entries(RECIPE_FIELDS).map(([k, v]) => `- "${k}": ${v}`).join('\n');

  async function mistralRecipe(system, userContent) {
    const key = requireKey();
    let res;
    try {
      res = await fetch('https://api.mistral.ai/v1/chat/completions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: PROVIDERS.mistral.model,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: system + JSON_FORMAT_INSTRUCTIONS },
            { role: 'user', content: userContent },
          ],
        }),
      });
    } catch {
      throw new Error('Could not reach the Mistral API. Check your internet connection.');
    }
    if (!res.ok) throw new Error(await readError(res, 'Mistral'));
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    if (!text) throw new Error('The AI returned no recipe. Try again.');
    return parseRecipeJson(text);
  }

  /* ---------- Anthropic Claude ---------- */

  const CLAUDE_SCHEMA = {
    type: 'object',
    properties: {
      name: { type: 'string', description: RECIPE_FIELDS.name },
      description: { type: 'string', description: RECIPE_FIELDS.description },
      servings: { type: 'string', description: RECIPE_FIELDS.servings },
      prepTime: { type: 'string', description: RECIPE_FIELDS.prepTime },
      cookTime: { type: 'string', description: RECIPE_FIELDS.cookTime },
      ingredients: { type: 'array', items: { type: 'string' }, description: RECIPE_FIELDS.ingredients },
      steps: { type: 'array', items: { type: 'string' }, description: RECIPE_FIELDS.steps },
      tags: { type: 'array', items: { type: 'string' }, description: RECIPE_FIELDS.tags },
    },
    required: ['name', 'description', 'servings', 'prepTime', 'cookTime', 'ingredients', 'steps', 'tags'],
    additionalProperties: false,
  };

  async function claudeRecipe(system, userContent) {
    const key = requireKey();
    let res;
    try {
      res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: PROVIDERS.claude.model,
          max_tokens: 16000,
          thinking: { type: 'adaptive' },
          system,
          output_config: { format: { type: 'json_schema', schema: CLAUDE_SCHEMA } },
          messages: [{ role: 'user', content: userContent }],
        }),
      });
    } catch {
      throw new Error('Could not reach the Claude API. Check your internet connection.');
    }
    if (!res.ok) throw new Error(await readError(res, 'Claude'));
    const data = await res.json();
    if (data.stop_reason === 'refusal') throw new Error('The AI declined this request. Try rephrasing it.');
    const textBlock = data.content.find((b) => b.type === 'text');
    if (!textBlock) throw new Error('The AI returned no recipe. Try again.');
    return parseRecipeJson(textBlock.text);
  }

  /* ---------- dispatch + recipe tasks ---------- */

  function generateRecipe(system, userContent) {
    const provider = getProvider();
    if (provider === 'mistral') return mistralRecipe(system, userContent);
    if (provider === 'claude') return claudeRecipe(system, userContent);
    return geminiRecipe(system, userContent);
  }

  // "Make Your Own Recipe": user describes ingredients on hand + ideas/cravings.
  async function makeYourOwnRecipe({ ingredients, ideas }) {
    const parts = [];
    if (ingredients && ingredients.trim()) parts.push(`Ingredients I have on hand:\n${ingredients.trim()}`);
    if (ideas && ideas.trim()) parts.push(`My ideas, cravings, or constraints:\n${ideas.trim()}`);
    if (!parts.length) {
      throw new Error('Tell the AI what ingredients you have or what you are craving.');
    }
    return generateRecipe(
      'You are a creative, practical home-cooking chef. Design a single delicious recipe ' +
        'the user can realistically make. Prefer the ingredients they already have; only add ' +
        'common pantry staples (salt, oil, butter, basic spices) beyond that, and respect any ' +
        'constraints they mention. Give clear quantities and step-by-step instructions a home ' +
        'cook can follow.',
      parts.join('\n\n')
    );
  }

  // "Add Recipe" AI assist: user gives a dish name and ingredients; AI writes the rest.
  async function completeRecipe({ name, ingredients }) {
    if (!name || !name.trim()) {
      throw new Error('Give the recipe a name first so the AI knows what to write.');
    }
    const lines = [`Dish name: ${name.trim()}`];
    if (ingredients && ingredients.trim()) lines.push(`Ingredients to use:\n${ingredients.trim()}`);
    return generateRecipe(
      'You are a recipe writer. Given a dish name (and possibly a list of ingredients), write ' +
        'the complete recipe for that exact dish. If ingredients are provided, keep them all and ' +
        'add quantities plus anything essential that is missing. Keep the provided dish name as ' +
        'the recipe name. Write clear step-by-step instructions for a home cook.',
      lines.join('\n\n')
    );
  }

  // URL-import fallback: no JSON-LD found, so ask the AI to read the page text.
  async function extractRecipeFromPage(pageText, url) {
    const trimmed = pageText.length > 100000 ? pageText.slice(0, 100000) : pageText;
    const recipe = await generateRecipe(
      'You extract recipes from web page text. Reproduce the recipe on the page faithfully — ' +
        'its exact name, ingredients with their quantities, and instructions. Do not invent ' +
        'ingredients or steps that are not on the page. If the page truly contains no recipe, ' +
        'return a recipe whose name is exactly "NO_RECIPE_FOUND".',
      `Page URL: ${url}\n\nPage text:\n${trimmed}`
    );
    if (recipe.name === 'NO_RECIPE_FOUND') {
      throw new Error('No recipe could be found on that page.');
    }
    recipe.source = url;
    return recipe;
  }

  window.RecipeAI = {
    makeYourOwnRecipe,
    completeRecipe,
    extractRecipeFromPage,
    getApiKey,
    setApiKey,
    getProvider,
    setProvider,
    PROVIDERS,
  };
})();
