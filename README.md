# 🍲 My Recipe Book

An interactive recipe book that runs entirely in your browser — straight from GitHub
Pages, nothing to download or install.

**Open it here → `https://azxfoo-dev.github.io/Recipe-Book/`**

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
- **Settings** — paste your Anthropic API key to turn on the AI features, and export or
  import your whole book as a JSON backup.

## Enabling the AI features

The AI features call the Claude API (`claude-opus-4-8`) directly from your browser. Get
an API key from [platform.claude.com](https://platform.claude.com/), then paste it into
the **Settings** tab. The key is stored only in your browser's local storage and is sent
only to Anthropic.

Everything else (adding, importing, browsing) works with no key.

## Where your data lives

Recipes, photos, and your API key are stored in your browser (localStorage) on the device
you use — there is no server. Use **Settings → Export book** to back up your recipes or
move them to another device.

## Running locally (optional)

It's a static site, so any web server works:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

## Deployment

Pushes to this repository deploy automatically to GitHub Pages via
`.github/workflows/pages.yml`.
