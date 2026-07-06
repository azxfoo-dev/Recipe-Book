# 🍲 My Recipe Book

An interactive recipe book web app. Collect recipes as beautiful cards, import them from
any recipe website, and let an AI chef write recipes for you.

## Features

- **My Recipes** — a card grid of your whole book, with search, tag filters, and favorites.
  Open any card for a full recipe view with check-off ingredient and step lists, edit,
  print, and delete.
- **Add Recipe** — the fast path: optionally drop in a photo, type a name, paste the
  recipe. Or press **✨ Write it for me** and the AI turns just a name (plus any
  ingredients you list) into a complete recipe.
- **Import from URL** — paste a link to any recipe page. The importer reads the site's
  structured recipe data (JSON-LD, which nearly all recipe sites publish); if the page
  doesn't have any, the AI reads the page text instead.
- **AI Kitchen — Make Your Own Recipe** — tell the AI what ingredients you have and what
  you're craving, and it invents a recipe you can save straight into your book.
- **Settings** — paste your Anthropic API key to turn on the AI features.

## Getting started

```bash
npm install
npm start
```

Then open **http://localhost:3000**.

### Enabling the AI features

The AI features use the Claude API (`claude-opus-4-8`). Get an API key from
[platform.claude.com](https://platform.claude.com/), then paste it into the **Settings**
tab. Alternatively, set the `ANTHROPIC_API_KEY` environment variable before starting the
server.

Everything else (adding, importing via structured data, browsing) works with no key.

## Where your data lives

- Recipes: `data/recipes.json`
- Settings (API key): `data/settings.json`
- Uploaded photos: `uploads/`

All local to the server — nothing is sent anywhere except recipe pages you import and the
Claude API for AI features.
