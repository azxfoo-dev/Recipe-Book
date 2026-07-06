const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const store = require('./lib/store');
const { parseRecipeFromHtml } = require('./lib/jsonld');
const { makeYourOwnRecipe, completeRecipe, extractRecipeFromPage, AiError } = require('./lib/ai');

const app = express();
const PORT = process.env.PORT || 3000;
const UPLOADS_DIR = path.join(__dirname, 'uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

app.use(express.json({ limit: '15mb' })); // photos arrive as base64 JSON
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(UPLOADS_DIR));

// ---- photo handling -------------------------------------------------------

const PHOTO_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

// Accepts {data: <base64>, type: <mime>} and returns a "/uploads/..." path.
function savePhoto(photo) {
  const ext = PHOTO_TYPES[photo.type];
  if (!ext) throw Object.assign(new Error('Unsupported image type'), { status: 400 });
  const name = `${crypto.randomUUID()}.${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, name), Buffer.from(photo.data, 'base64'));
  return `/uploads/${name}`;
}

function cleanRecipeInput(body) {
  const toLines = (v) =>
    Array.isArray(v) ? v.map(String).map((s) => s.trim()).filter(Boolean)
    : String(v || '').split('\n').map((s) => s.trim()).filter(Boolean);
  const recipe = {
    name: String(body.name || '').trim(),
    description: String(body.description || '').trim(),
    servings: String(body.servings || '').trim(),
    prepTime: String(body.prepTime || '').trim(),
    cookTime: String(body.cookTime || '').trim(),
    ingredients: toLines(body.ingredients),
    steps: toLines(body.steps),
    tags: toLines(Array.isArray(body.tags) ? body.tags : String(body.tags || '').split(','))
      .map((t) => t.toLowerCase()),
    source: String(body.source || '').trim(),
    favorite: Boolean(body.favorite),
  };
  if (body.photoUpload && body.photoUpload.data) {
    recipe.photo = savePhoto(body.photoUpload);
  } else if (typeof body.photo === 'string') {
    recipe.photo = body.photo.trim();
  }
  return recipe;
}

// ---- recipes CRUD ---------------------------------------------------------

app.get('/api/recipes', (req, res) => {
  res.json(store.listRecipes());
});

app.post('/api/recipes', (req, res, next) => {
  try {
    const recipe = cleanRecipeInput(req.body);
    if (!recipe.name) return res.status(400).json({ error: 'A recipe needs a name.' });
    res.status(201).json(store.saveRecipe(recipe));
  } catch (err) {
    next(err);
  }
});

app.put('/api/recipes/:id', (req, res, next) => {
  try {
    const existing = store.getRecipe(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Recipe not found.' });
    const patch = req.body.favoriteOnly
      ? { favorite: Boolean(req.body.favorite) }
      : cleanRecipeInput(req.body);
    res.json(store.saveRecipe({ ...patch, id: req.params.id }));
  } catch (err) {
    next(err);
  }
});

app.delete('/api/recipes/:id', (req, res) => {
  if (!store.deleteRecipe(req.params.id)) {
    return res.status(404).json({ error: 'Recipe not found.' });
  }
  res.json({ ok: true });
});

// ---- import from URL ------------------------------------------------------

app.post('/api/import', async (req, res, next) => {
  try {
    const url = String(req.body.url || '').trim();
    if (!/^https?:\/\//i.test(url)) {
      return res.status(400).json({ error: 'Enter a full URL starting with http(s)://' });
    }
    let html;
    try {
      const page = await fetch(url, {
        redirect: 'follow',
        headers: { 'User-Agent': 'Mozilla/5.0 (RecipeBook/1.0)', Accept: 'text/html' },
        signal: AbortSignal.timeout(20000),
      });
      if (!page.ok) throw new Error(`HTTP ${page.status}`);
      html = await page.text();
    } catch (err) {
      return res.status(502).json({ error: `Could not fetch that page (${err.message}).` });
    }

    const parsed = parseRecipeFromHtml(html, url);
    if (parsed) return res.json({ recipe: parsed, method: 'structured-data' });

    // No structured data — fall back to AI extraction if a key is configured.
    const hasKey = Boolean(store.getSettings().apiKey || process.env.ANTHROPIC_API_KEY);
    if (!hasKey) {
      return res.status(422).json({
        error:
          'No recipe data found on that page. Add an Anthropic API key in Settings and the AI can read the page instead.',
      });
    }
    const text = html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ');
    const recipe = await extractRecipeFromPage(text, url);
    res.json({ recipe, method: 'ai' });
  } catch (err) {
    next(err);
  }
});

// ---- AI endpoints ---------------------------------------------------------

app.post('/api/ai/create', async (req, res, next) => {
  try {
    res.json({ recipe: await makeYourOwnRecipe(req.body) });
  } catch (err) {
    next(err);
  }
});

app.post('/api/ai/complete', async (req, res, next) => {
  try {
    res.json({ recipe: await completeRecipe(req.body) });
  } catch (err) {
    next(err);
  }
});

// ---- settings -------------------------------------------------------------

app.get('/api/settings', (req, res) => {
  const { apiKey } = store.getSettings();
  const envKey = Boolean(process.env.ANTHROPIC_API_KEY);
  res.json({
    hasKey: Boolean(apiKey) || envKey,
    keyPreview: apiKey ? `${apiKey.slice(0, 10)}…${apiKey.slice(-4)}` : envKey ? '(from environment)' : '',
    model: 'claude-opus-4-8',
  });
});

app.post('/api/settings', (req, res) => {
  const apiKey = String(req.body.apiKey || '').trim();
  store.saveSettings({ apiKey });
  res.json({ ok: true, hasKey: Boolean(apiKey || process.env.ANTHROPIC_API_KEY) });
});

// ---- errors ---------------------------------------------------------------

app.use((err, req, res, next) => {
  if (err instanceof AiError || err.status) {
    return res.status(err.status || 500).json({ error: err.message });
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

app.listen(PORT, () => {
  console.log(`Recipe Book is cooking at http://localhost:${PORT}`);
});
