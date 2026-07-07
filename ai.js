// AI features, powered by the Claude API — called directly from the browser.
// (This is a static site with no build step or server, so we use the raw
// Messages API over fetch with the CORS opt-in header instead of the npm SDK.)
(function () {
  const MODEL = 'claude-opus-4-8';
  const API_URL = 'https://api.anthropic.com/v1/messages';
  const KEY_STORAGE = 'recipebook.apikey';

  const RECIPE_SCHEMA = {
    type: 'object',
    properties: {
      name: { type: 'string', description: 'The recipe title' },
      description: { type: 'string', description: '1-2 appetizing sentences about the dish' },
      servings: { type: 'string', description: 'e.g. "4 servings"' },
      prepTime: { type: 'string', description: 'e.g. "15 min"' },
      cookTime: { type: 'string', description: 'e.g. "35 min"' },
      ingredients: {
        type: 'array',
        items: { type: 'string' },
        description: 'One ingredient per entry, with quantity, e.g. "2 cups flour"',
      },
      steps: {
        type: 'array',
        items: { type: 'string' },
        description: 'One instruction per entry, in cooking order',
      },
      tags: {
        type: 'array',
        items: { type: 'string' },
        description: '2-5 short lowercase tags, e.g. "dinner", "italian", "vegetarian"',
      },
    },
    required: ['name', 'description', 'servings', 'prepTime', 'cookTime', 'ingredients', 'steps', 'tags'],
    additionalProperties: false,
  };

  function getApiKey() {
    return localStorage.getItem(KEY_STORAGE) || '';
  }
  function setApiKey(key) {
    if (key) localStorage.setItem(KEY_STORAGE, key);
    else localStorage.removeItem(KEY_STORAGE);
  }

  async function generateRecipe(system, userContent) {
    const apiKey = getApiKey();
    if (!apiKey) {
      throw new Error('No API key yet — add your Anthropic API key in Settings to use AI features.');
    }
    let res;
    try {
      res = await fetch(API_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: MODEL,
          max_tokens: 16000,
          thinking: { type: 'adaptive' },
          system,
          output_config: { format: { type: 'json_schema', schema: RECIPE_SCHEMA } },
          messages: [{ role: 'user', content: userContent }],
        }),
      });
    } catch {
      throw new Error('Could not reach the Claude API. Check your internet connection.');
    }
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      if (res.status === 401) throw new Error('Your Anthropic API key was rejected. Check it in Settings.');
      if (res.status === 429) throw new Error('Rate limited by the Claude API. Wait a moment and try again.');
      throw new Error(body?.error?.message || `Claude API error (${res.status}).`);
    }
    const data = await res.json();
    if (data.stop_reason === 'refusal') {
      throw new Error('The AI declined this request. Try rephrasing it.');
    }
    const textBlock = data.content.find((b) => b.type === 'text');
    if (!textBlock) throw new Error('The AI returned no recipe. Try again.');
    return JSON.parse(textBlock.text);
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
    const trimmed = pageText.length > 150000 ? pageText.slice(0, 150000) : pageText;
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

  window.RecipeAI = { makeYourOwnRecipe, completeRecipe, extractRecipeFromPage, getApiKey, setApiKey, MODEL };
})();
