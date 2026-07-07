// Extract a schema.org Recipe from a web page's JSON-LD (browser version).
// Most recipe sites (AllRecipes, NYT Cooking, Serious Eats, food blogs on
// WordPress Recipe Maker, etc.) embed their recipe this way.
(function () {
  function extractJsonLdBlocks(html) {
    const blocks = [];
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script[type="application/ld+json"]').forEach((script) => {
      const raw = script.textContent.trim();
      try {
        blocks.push(JSON.parse(raw));
      } catch {
        // Some sites leave trailing commas or HTML comments; try a light cleanup.
        try {
          blocks.push(JSON.parse(raw.replace(/<!--[\s\S]*?-->/g, '').replace(/,\s*([}\]])/g, '$1')));
        } catch {
          // skip unparseable block
        }
      }
    });
    return blocks;
  }

  function isRecipeType(node) {
    const t = node && node['@type'];
    if (!t) return false;
    return Array.isArray(t) ? t.includes('Recipe') : t === 'Recipe';
  }

  function findRecipeNode(value) {
    if (!value) return null;
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = findRecipeNode(item);
        if (found) return found;
      }
      return null;
    }
    if (typeof value === 'object') {
      if (isRecipeType(value)) return value;
      if (value['@graph']) return findRecipeNode(value['@graph']);
    }
    return null;
  }

  function asText(value) {
    if (value == null) return '';
    if (typeof value === 'string') return decodeEntities(value.trim());
    if (Array.isArray(value)) return asText(value[0]);
    if (typeof value === 'object') return asText(value.text || value.name || value['@value']);
    return String(value);
  }

  function decodeEntities(s) {
    return s
      .replace(/<[^>]*>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&nbsp;/g, ' ')
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_, num) => String.fromCodePoint(Number(num)))
      .replace(/\s+/g, ' ')
      .trim();
  }

  function imageUrl(image) {
    if (!image) return '';
    if (typeof image === 'string') return image;
    if (Array.isArray(image)) return imageUrl(image[0]);
    if (typeof image === 'object') return image.url || '';
    return '';
  }

  // "PT1H30M" -> "1 hr 30 min"
  function humanDuration(iso) {
    if (!iso || typeof iso !== 'string') return '';
    const m = iso.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
    if (!m) return iso;
    const [, d, h, min] = m;
    const parts = [];
    if (d) parts.push(`${d} day${d > 1 ? 's' : ''}`);
    if (h) parts.push(`${h} hr`);
    if (min) parts.push(`${min} min`);
    return parts.join(' ') || '';
  }

  function flattenInstructions(instructions, out = []) {
    if (!instructions) return out;
    if (typeof instructions === 'string') {
      instructions
        .split(/\n+/)
        .map((s) => decodeEntities(s))
        .filter(Boolean)
        .forEach((s) => out.push(s));
      return out;
    }
    if (Array.isArray(instructions)) {
      instructions.forEach((item) => flattenInstructions(item, out));
      return out;
    }
    if (typeof instructions === 'object') {
      const t = instructions['@type'];
      if (t === 'HowToSection' && instructions.itemListElement) {
        const section = asText(instructions.name);
        if (section) out.push(`— ${section} —`);
        flattenInstructions(instructions.itemListElement, out);
        return out;
      }
      const text = asText(instructions.text || instructions.name);
      if (text) out.push(text);
      return out;
    }
    return out;
  }

  function toTags(...values) {
    const tags = new Set();
    for (const v of values) {
      if (!v) continue;
      const items = Array.isArray(v) ? v : String(v).split(',');
      for (const item of items) {
        const t = decodeEntities(String(item)).toLowerCase();
        if (t && t.length <= 30) tags.add(t);
      }
    }
    return [...tags].slice(0, 8);
  }

  // Returns a recipe draft object, or null if no Recipe JSON-LD was found.
  window.parseRecipeFromHtml = function (html, sourceUrl) {
    const node = findRecipeNode(extractJsonLdBlocks(html));
    if (!node) return null;

    const ingredients = (node.recipeIngredient || node.ingredients || [])
      .map((i) => decodeEntities(String(i)))
      .filter(Boolean);
    const steps = flattenInstructions(node.recipeInstructions);
    if (!ingredients.length && !steps.length) return null;

    return {
      name: asText(node.name) || 'Imported recipe',
      description: asText(node.description),
      photo: imageUrl(node.image),
      servings: asText(node.recipeYield),
      prepTime: humanDuration(node.prepTime),
      cookTime: humanDuration(node.cookTime) || humanDuration(node.totalTime),
      ingredients,
      steps,
      tags: toTags(node.keywords, node.recipeCategory, node.recipeCuisine),
      source: sourceUrl,
    };
  };
})();
