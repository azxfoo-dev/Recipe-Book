// AI features — now proxying through backend to use shared API keys
// Default provider can be configured in the backend
(function () {
  const PROVIDER_STORAGE = 'recipebook.provider';

  // Providers supported by the backend
  const PROVIDERS = {
    gemini: {
      label: 'Google Gemini (shared key)',
      model: 'gemini-2.5-flash',
      keyUrl: null, // No longer needed - using backend
      keyHint: null,
    },
    mistral: {
      label: 'Mistral (shared key)',
      model: 'mistral-small-latest',
      keyUrl: null, // No longer needed - using backend
      keyHint: null,
    },
    // Claude is disabled since we're only supporting Mistral and Gemini in the backend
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
    return PROVIDERS[p] ? p : 'mistral'; // Default to mistral (with gemini fallback)
  }
  function setProvider(p) {
    if (PROVIDERS[p]) localStorage.setItem(PROVIDER_STORAGE, p);
  }

  // No longer need API key management in the frontend
  function getApiKey(provider = getProvider()) {
    return ''; // Keys are managed in the backend
  }
  function setApiKey(key, provider = getProvider()) {
    // No-op: keys are managed in the backend
    console.log('API keys are now managed in the backend. No action needed.');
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

  // Generic function to call the backend API
  async function callBackend(prompt, system) {
    const provider = getProvider();
    
    try {
      const res = await fetch('/api/generate-recipe', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          prompt: prompt,
          system: system,
          provider: provider,
        }),
      });

      if (!res.ok) {
        const error = await res.json().catch(() => ({}));
        
        // Handle rate limiting
        if (res.status === 429) {
          const retryAfter = error.retryAfter || 60;
          throw new Error(
            `Too many requests. Please wait ${retryAfter} seconds and try again.`
          );
        }
        
        // Handle other errors
        if (error.error) {
          throw new Error(error.error);
        }
        
        throw new Error(`Backend error: ${res.status}`);
      }

      const data = await res.json();
      return data.content;
    } catch (err) {
      // If the backend call fails, provide a user-friendly error
      if (err.message.includes('Failed to fetch')) {
        throw new Error('Could not reach the AI service. Check your internet connection.');
      }
      throw err;
    }
  }

  // Generate a recipe using the backend
  async function generateRecipe(system, userContent) {
    const content = await callBackend(userContent, system);
    return parseRecipeJson(content);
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
