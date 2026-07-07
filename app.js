/* Recipe Book front-end — static version. Everything lives in this browser. */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

const BOOK_STORAGE = 'recipebook.recipes';

let recipes = [];
let activeTag = null;
let favsOnly = false;
let editingId = null;      // recipe id when the Add form is in edit mode
let pendingPhoto = null;   // data URL chosen in the Add form
let importDraft = null;    // recipe parsed from a URL, awaiting save
let aiDraft = null;        // recipe generated in AI Kitchen, awaiting save

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function setStatus(el, message, kind = '') {
  el.textContent = message;
  el.className = `status ${kind}`;
}

/* ---------- storage ---------- */

function loadBook() {
  try {
    recipes = JSON.parse(localStorage.getItem(BOOK_STORAGE)) || [];
  } catch {
    recipes = [];
  }
}

function persistBook() {
  try {
    localStorage.setItem(BOOK_STORAGE, JSON.stringify(recipes));
  } catch {
    alert(
      'Your browser storage is full, so this change could not be saved. ' +
        'Try removing some photos or old recipes, or export your book as a backup.'
    );
  }
}

function cleanRecipe(input) {
  const toLines = (v) =>
    Array.isArray(v) ? v.map(String).map((s) => s.trim()).filter(Boolean)
    : String(v || '').split('\n').map((s) => s.trim()).filter(Boolean);
  return {
    name: String(input.name || '').trim(),
    description: String(input.description || '').trim(),
    servings: String(input.servings || '').trim(),
    prepTime: String(input.prepTime || '').trim(),
    cookTime: String(input.cookTime || '').trim(),
    ingredients: toLines(input.ingredients),
    steps: toLines(input.steps),
    tags: toLines(Array.isArray(input.tags) ? input.tags : String(input.tags || '').split(','))
      .map((t) => t.toLowerCase()),
    photo: String(input.photo || ''),
    source: String(input.source || '').trim(),
  };
}

function saveRecipe(input, id = null) {
  const now = new Date().toISOString();
  if (id) {
    const i = recipes.findIndex((r) => r.id === id);
    if (i !== -1) recipes[i] = { ...recipes[i], ...cleanRecipe(input), updatedAt: now };
  } else {
    recipes.unshift({
      id: crypto.randomUUID(),
      favorite: false,
      ...cleanRecipe(input),
      createdAt: now,
      updatedAt: now,
    });
  }
  persistBook();
}

function deleteRecipe(id) {
  recipes = recipes.filter((r) => r.id !== id);
  persistBook();
}

function toggleFavorite(id) {
  const r = recipes.find((x) => x.id === id);
  if (r) {
    r.favorite = !r.favorite;
    persistBook();
  }
  return r?.favorite;
}

/* ---------- navigation ---------- */

function showView(name) {
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === name));
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${name}`));
}

$$('.tab').forEach((tab) =>
  tab.addEventListener('click', () => {
    if (tab.dataset.view === 'add' && editingId) resetForm();
    showView(tab.dataset.view);
  })
);

/* ---------- recipe grid ---------- */

function visibleRecipes() {
  const q = $('#search').value.trim().toLowerCase();
  return recipes.filter((r) => {
    if (favsOnly && !r.favorite) return false;
    if (activeTag && !(r.tags || []).includes(activeTag)) return false;
    if (!q) return true;
    const hay = [r.name, r.description, ...(r.tags || []), ...(r.ingredients || [])]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
}

function renderGrid() {
  const grid = $('#recipe-grid');
  const list = visibleRecipes();
  $('#empty-state').classList.toggle('hidden', recipes.length > 0);

  // tag chips
  const tagCounts = {};
  recipes.forEach((r) => (r.tags || []).forEach((t) => (tagCounts[t] = (tagCounts[t] || 0) + 1)));
  const topTags = Object.entries(tagCounts).sort((a, b) => b[1] - a[1]).slice(0, 12);
  $('#tag-row').innerHTML = topTags
    .map(
      ([t]) =>
        `<button class="chip ${t === activeTag ? 'active' : ''}" data-tag="${esc(t)}">${esc(t)}</button>`
    )
    .join('');
  $$('#tag-row .chip').forEach((chip) =>
    chip.addEventListener('click', () => {
      activeTag = activeTag === chip.dataset.tag ? null : chip.dataset.tag;
      renderGrid();
    })
  );

  grid.innerHTML = list
    .map((r) => {
      const time = [r.prepTime, r.cookTime].filter(Boolean).join(' + ');
      const meta = [r.servings, time].filter(Boolean).join(' · ');
      return `
      <article class="recipe-card" data-id="${r.id}">
        <div class="thumb-wrap">
          <div class="thumb">${r.photo ? `<img src="${esc(r.photo)}" alt="" loading="lazy" onerror="this.remove()">` : '🍽️'}</div>
          <button class="fav-btn ${r.favorite ? 'on' : ''}" data-fav="${r.id}" title="Favorite">♥</button>
        </div>
        <div class="body">
          <h3>${esc(r.name)}</h3>
          ${meta ? `<div class="meta">${esc(meta)}</div>` : ''}
          <div class="tags">${(r.tags || []).slice(0, 4).map((t) => `<span>${esc(t)}</span>`).join('')}</div>
        </div>
      </article>`;
    })
    .join('');

  $$('#recipe-grid .recipe-card').forEach((card) =>
    card.addEventListener('click', (e) => {
      if (e.target.closest('.fav-btn')) return;
      openModal(card.dataset.id);
    })
  );
  $$('#recipe-grid .fav-btn').forEach((btn) =>
    btn.addEventListener('click', () => {
      toggleFavorite(btn.dataset.fav);
      renderGrid();
    })
  );
}

$('#search').addEventListener('input', renderGrid);
$('#filter-favs').addEventListener('click', () => {
  favsOnly = !favsOnly;
  $('#filter-favs').classList.toggle('active', favsOnly);
  renderGrid();
});

/* ---------- full recipe rendering (modal + previews) ---------- */

function recipeBodyHtml(r) {
  const time = [
    r.servings,
    r.prepTime && `prep ${r.prepTime}`,
    r.cookTime && `cook ${r.cookTime}`,
  ].filter(Boolean).join(' · ');
  return `
    ${r.photo ? `<img class="hero" src="${esc(r.photo)}" alt="" onerror="this.remove()">` : ''}
    <div class="inner">
      <h3>${esc(r.name)}</h3>
      ${time ? `<div class="meta">${esc(time)}</div>` : ''}
      ${r.description ? `<p class="desc">${esc(r.description)}</p>` : ''}
      <div class="cols">
        <div>
          <h4>Ingredients</h4>
          <ul class="check-list">
            ${(r.ingredients || []).map((i) => `<li><input type="checkbox">${esc(i)}</li>`).join('')}
          </ul>
        </div>
        <div>
          <h4>Steps</h4>
          <ol class="step-list">
            ${(r.steps || []).map((s) => `<li><span>${esc(s)}</span></li>`).join('')}
          </ol>
        </div>
      </div>
      ${r.source ? `<p class="source">Source: <a href="${esc(r.source)}" target="_blank" rel="noopener">${esc(r.source)}</a></p>` : ''}
    </div>`;
}

function wireChecklists(root) {
  root.querySelectorAll('.check-list li, .step-list li').forEach((li) => {
    li.addEventListener('click', (e) => {
      const box = li.querySelector('input[type=checkbox]');
      if (box && e.target !== box) box.checked = !box.checked;
      li.classList.toggle('done', box ? box.checked : !li.classList.contains('done'));
    });
  });
}

/* ---------- detail modal ---------- */

function openModal(id) {
  const r = recipes.find((x) => x.id === id);
  if (!r) return;
  const card = $('#modal-card');
  card.className = 'modal-card recipe-full';
  card.innerHTML = `
    ${recipeBodyHtml(r)}
    <div class="recipe-actions">
      <button class="btn secondary" id="m-fav">${r.favorite ? '♥ Favorited' : '♡ Favorite'}</button>
      <button class="btn ghost" id="m-edit">✏️ Edit</button>
      <button class="btn ghost" id="m-print">🖨️ Print</button>
      <span class="spacer" style="flex:1"></span>
      <button class="btn danger" id="m-delete">Delete</button>
      <button class="btn ghost" id="m-close">Close</button>
    </div>`;
  wireChecklists(card);
  $('#m-close').addEventListener('click', closeModal);
  $('#m-print').addEventListener('click', () => window.print());
  $('#m-fav').addEventListener('click', () => {
    const fav = toggleFavorite(r.id);
    $('#m-fav').textContent = fav ? '♥ Favorited' : '♡ Favorite';
    renderGrid();
  });
  $('#m-edit').addEventListener('click', () => {
    closeModal();
    fillForm(r, r.id);
    showView('add');
  });
  $('#m-delete').addEventListener('click', () => {
    if (!confirm(`Delete "${r.name}" from your book?`)) return;
    deleteRecipe(r.id);
    closeModal();
    renderGrid();
  });
  $('#modal').classList.remove('hidden');
}

function closeModal() {
  $('#modal').classList.add('hidden');
}
$('#modal').addEventListener('click', (e) => {
  if (e.target === $('#modal')) closeModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeModal();
});

/* ---------- add / edit form ---------- */

function formValues() {
  return {
    name: $('#f-name').value,
    description: $('#f-description').value,
    servings: $('#f-servings').value,
    prepTime: $('#f-prep').value,
    cookTime: $('#f-cook').value,
    ingredients: $('#f-ingredients').value,
    steps: $('#f-steps').value,
    tags: $('#f-tags').value,
  };
}

function fillForm(r, id = null) {
  editingId = id;
  pendingPhoto = null;
  $('#add-title').textContent = id ? `Edit: ${r.name}` : 'Add a recipe';
  $('#btn-cancel-edit').classList.toggle('hidden', !id);
  $('#f-name').value = r.name || '';
  $('#f-description').value = r.description || '';
  $('#f-servings').value = r.servings || '';
  $('#f-prep').value = r.prepTime || '';
  $('#f-cook').value = r.cookTime || '';
  $('#f-ingredients').value = (r.ingredients || []).join('\n');
  $('#f-steps').value = (r.steps || []).join('\n');
  $('#f-tags').value = (r.tags || []).join(', ');
  const preview = $('#photo-preview');
  if (r.photo) {
    preview.src = r.photo;
    preview.classList.remove('hidden');
    $('#photo-hint').classList.add('hidden');
  } else {
    preview.classList.add('hidden');
    $('#photo-hint').classList.remove('hidden');
  }
}

function resetForm() {
  fillForm({}, null);
  $('#photo-input').value = '';
  setStatus($('#add-status'), '');
}

$('#btn-cancel-edit').addEventListener('click', () => {
  resetForm();
  showView('recipes');
});

// Downscale photos so a whole book of them fits in localStorage.
function fileToPhotoDataUrl(file, maxDim = 900) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That image could not be read.'));
    };
    img.src = url;
  });
}

$('#photo-input').addEventListener('change', async () => {
  const file = $('#photo-input').files[0];
  if (!file) return;
  try {
    pendingPhoto = await fileToPhotoDataUrl(file);
    $('#photo-preview').src = pendingPhoto;
    $('#photo-preview').classList.remove('hidden');
    $('#photo-hint').classList.add('hidden');
  } catch (err) {
    setStatus($('#add-status'), err.message, 'error');
  }
});

$('#recipe-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const status = $('#add-status');
  const payload = formValues();
  if (!payload.name.trim()) {
    setStatus(status, 'A recipe needs a name.', 'error');
    return;
  }
  payload.photo = pendingPhoto || (editingId ? recipes.find((r) => r.id === editingId)?.photo : '') || '';
  saveRecipe(payload, editingId);
  resetForm();
  renderGrid();
  showView('recipes');
});

$('#btn-ai-complete').addEventListener('click', async () => {
  const status = $('#add-status');
  const btn = $('#btn-ai-complete');
  const name = $('#f-name').value.trim();
  if (!name) {
    setStatus(status, 'Give the recipe a name first — the AI writes the rest.', 'error');
    return;
  }
  btn.disabled = true;
  setStatus(status, 'The AI chef is writing your recipe…', 'busy');
  try {
    const recipe = await RecipeAI.completeRecipe({ name, ingredients: $('#f-ingredients').value });
    const keepPhoto = pendingPhoto; // don't lose a chosen photo
    fillForm({ ...recipe, photo: null }, editingId);
    pendingPhoto = keepPhoto;
    if (keepPhoto) {
      $('#photo-preview').src = keepPhoto;
      $('#photo-preview').classList.remove('hidden');
      $('#photo-hint').classList.add('hidden');
    }
    setStatus(status, 'Done! Review, tweak anything you like, then save.', 'ok');
  } catch (err) {
    setStatus(status, err.message, 'error');
  } finally {
    btn.disabled = false;
  }
});

/* ---------- import from URL ---------- */

// Browsers block cross-site reads (CORS), so fall back to public CORS relays.
async function fetchPageHtml(url) {
  const attempts = [
    url,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
    `https://corsproxy.io/?url=${encodeURIComponent(url)}`,
  ];
  for (const attempt of attempts) {
    try {
      const res = await fetch(attempt, { signal: AbortSignal.timeout(20000) });
      if (res.ok) {
        const text = await res.text();
        if (text && text.length > 200) return text;
      }
    } catch {
      // try the next route
    }
  }
  throw new Error(
    'Could not fetch that page from the browser. The site may block automated readers — ' +
      'you can still copy the recipe into the Add Recipe tab.'
  );
}

function renderDraft(containerSel, draft, onSave, onEdit) {
  const el = $(containerSel);
  el.innerHTML = `
    <div class="card recipe-full">
      ${recipeBodyHtml(draft)}
      <div class="recipe-actions">
        <button class="btn primary" data-act="save">📖 Save to my book</button>
        <button class="btn ghost" data-act="edit">✏️ Edit before saving</button>
      </div>
    </div>`;
  wireChecklists(el);
  el.querySelector('[data-act=save]').addEventListener('click', onSave);
  el.querySelector('[data-act=edit]').addEventListener('click', onEdit);
}

$('#import-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const status = $('#import-status');
  const btn = $('#btn-import');
  const url = $('#import-url').value.trim();
  btn.disabled = true;
  setStatus(status, 'Reading the page…', 'busy');
  $('#import-preview').innerHTML = '';
  try {
    const html = await fetchPageHtml(url);
    let recipe = parseRecipeFromHtml(html, url);
    let method = 'structured-data';
    if (!recipe) {
      if (!RecipeAI.getApiKey()) {
        throw new Error(
          'No recipe data found on that page. Add an Anthropic API key in Settings and the AI can read the page instead.'
        );
      }
      setStatus(status, 'No recipe data on the page — asking the AI to read it…', 'busy');
      const text = new DOMParser()
        .parseFromString(html, 'text/html')
        .body.textContent.replace(/\s+/g, ' ');
      recipe = await RecipeAI.extractRecipeFromPage(text, url);
      method = 'ai';
    }
    importDraft = recipe;
    setStatus(
      status,
      method === 'ai' ? 'The AI read the page and found this recipe:' : 'Found it! Here is the recipe:',
      'ok'
    );
    renderDraft(
      '#import-preview',
      recipe,
      () => {
        saveRecipe(importDraft);
        $('#import-preview').innerHTML = '';
        $('#import-url').value = '';
        setStatus(status, 'Saved to your book! 🎉', 'ok');
        renderGrid();
        showView('recipes');
      },
      () => {
        fillForm(importDraft, null);
        showView('add');
      }
    );
  } catch (err) {
    setStatus(status, err.message, 'error');
  } finally {
    btn.disabled = false;
  }
});

/* ---------- AI kitchen ---------- */

$('#ai-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const status = $('#ai-status');
  const btn = $('#btn-ai-create');
  btn.disabled = true;
  setStatus(status, 'Your AI chef is thinking… this can take a minute.', 'busy');
  $('#ai-preview').innerHTML = '';
  try {
    const recipe = await RecipeAI.makeYourOwnRecipe({
      ingredients: $('#ai-ingredients').value,
      ideas: $('#ai-ideas').value,
    });
    aiDraft = recipe;
    setStatus(status, 'Bon appétit! Here is your recipe — save it or tweak the inputs and try again.', 'ok');
    renderDraft(
      '#ai-preview',
      recipe,
      () => {
        saveRecipe(aiDraft);
        $('#ai-preview').innerHTML = '';
        setStatus(status, 'Saved to your book! 🎉', 'ok');
        renderGrid();
        showView('recipes');
      },
      () => {
        fillForm(aiDraft, null);
        showView('add');
      }
    );
  } catch (err) {
    setStatus(status, err.message, 'error');
  } finally {
    btn.disabled = false;
  }
});

/* ---------- settings ---------- */

function refreshKeyStatus() {
  const provider = RecipeAI.getProvider();
  const info = RecipeAI.PROVIDERS[provider];
  const key = RecipeAI.getApiKey();
  $('#f-provider').value = provider;
  $('#key-label').textContent = `${info.label.replace(/ \(.*\)/, '')} API key`;
  $('#f-apikey').placeholder = info.keyHint;
  $('#key-help').innerHTML =
    `Get a ${provider === 'gemini' ? 'free ' : ''}key at ` +
    `<a href="${info.keyUrl}" target="_blank" rel="noopener">${info.keyUrl.replace('https://', '').replace(/\/$/, '')}</a>. ` +
    `The app uses the <code>${info.model}</code> model.`;
  setStatus(
    $('#key-status'),
    key
      ? `✓ ${info.label} key saved in this browser (${key.slice(0, 6)}…${key.slice(-4)}) — AI features are on.`
      : `No ${info.label} key yet — AI features are off until you add one.`,
    key ? 'ok' : ''
  );
}

$('#f-provider').addEventListener('change', () => {
  RecipeAI.setProvider($('#f-provider').value);
  refreshKeyStatus();
});

$('#settings-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const key = $('#f-apikey').value.trim();
  if (key) RecipeAI.setApiKey(key);
  $('#f-apikey').value = '';
  refreshKeyStatus();
});

$('#btn-clear-key').addEventListener('click', () => {
  RecipeAI.setApiKey('');
  refreshKeyStatus();
});

/* ---------- backup / restore ---------- */

$('#btn-export').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(recipes, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `recipe-book-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  setStatus($('#book-status'), `Exported ${recipes.length} recipe${recipes.length === 1 ? '' : 's'}.`, 'ok');
});

$('#btn-import-book').addEventListener('click', () => $('#book-file').click());

$('#book-file').addEventListener('change', () => {
  const file = $('#book-file').files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const incoming = JSON.parse(reader.result);
      if (!Array.isArray(incoming)) throw new Error();
      const existingIds = new Set(recipes.map((r) => r.id));
      let added = 0;
      for (const r of incoming) {
        if (!r || !r.name) continue;
        if (r.id && existingIds.has(r.id)) continue; // skip duplicates
        recipes.push({
          id: r.id || crypto.randomUUID(),
          favorite: Boolean(r.favorite),
          ...cleanRecipe(r),
          createdAt: r.createdAt || new Date().toISOString(),
          updatedAt: r.updatedAt || new Date().toISOString(),
        });
        added++;
      }
      persistBook();
      renderGrid();
      setStatus($('#book-status'), `Imported ${added} recipe${added === 1 ? '' : 's'}.`, 'ok');
    } catch {
      setStatus($('#book-status'), 'That file is not a recipe book export.', 'error');
    }
    $('#book-file').value = '';
  };
  reader.readAsText(file);
});

/* ---------- boot ---------- */

loadBook();
renderGrid();
refreshKeyStatus();
