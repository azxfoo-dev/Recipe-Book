// AI features, powered by the Claude API (@anthropic-ai/sdk).
const Anthropic = require('@anthropic-ai/sdk');
const { getSettings } = require('./store');

const MODEL = 'claude-opus-4-8';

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

class AiError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.status = status;
  }
}

function getClient() {
  const { apiKey } = getSettings();
  const key = apiKey || process.env.ANTHROPIC_API_KEY;
  if (!key) {
    throw new AiError(
      'No API key configured. Add your Anthropic API key in Settings to use AI features.',
      400
    );
  }
  return new Anthropic({ apiKey: key });
}

async function generateRecipe(system, userContent) {
  const client = getClient();
  let response;
  try {
    response = await client.messages.create({
      model: MODEL,
      max_tokens: 16000,
      thinking: { type: 'adaptive' },
      system,
      output_config: { format: { type: 'json_schema', schema: RECIPE_SCHEMA } },
      messages: [{ role: 'user', content: userContent }],
    });
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) {
      throw new AiError('Your Anthropic API key was rejected. Check it in Settings.', 401);
    }
    if (err instanceof Anthropic.RateLimitError) {
      throw new AiError('Rate limited by the Claude API. Wait a moment and try again.', 429);
    }
    if (err instanceof Anthropic.APIConnectionError) {
      throw new AiError('Could not reach the Claude API. Check your internet connection.', 502);
    }
    if (err instanceof Anthropic.APIError) {
      throw new AiError(`Claude API error: ${err.message}`, err.status || 500);
    }
    throw err;
  }

  if (response.stop_reason === 'refusal') {
    throw new AiError('The AI declined this request. Try rephrasing it.', 422);
  }
  const textBlock = response.content.find((b) => b.type === 'text');
  if (!textBlock) {
    throw new AiError('The AI returned no recipe. Try again.', 502);
  }
  return JSON.parse(textBlock.text);
}

// "Make Your Own Recipe": user describes ingredients on hand + ideas/cravings.
async function makeYourOwnRecipe({ ingredients, ideas }) {
  const parts = [];
  if (ingredients && ingredients.trim()) {
    parts.push(`Ingredients I have on hand:\n${ingredients.trim()}`);
  }
  if (ideas && ideas.trim()) {
    parts.push(`My ideas, cravings, or constraints:\n${ideas.trim()}`);
  }
  if (!parts.length) {
    throw new AiError('Tell the AI what ingredients you have or what you are craving.', 400);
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
    throw new AiError('Give the recipe a name first so the AI knows what to write.', 400);
  }
  const lines = [`Dish name: ${name.trim()}`];
  if (ingredients && ingredients.trim()) {
    lines.push(`Ingredients to use:\n${ingredients.trim()}`);
  }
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
    throw new AiError('No recipe could be found on that page.', 422);
  }
  recipe.source = url;
  return recipe;
}

module.exports = { makeYourOwnRecipe, completeRecipe, extractRecipeFromPage, AiError };
