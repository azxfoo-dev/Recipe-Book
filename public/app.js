/* Recipe Book front-end */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

let recipes = [];
let activeTag = null;
let favsOnly = false;
let editingId = null;      // recipe id when the Add form is in edit mode
let pendingPhoto = null;   // {data, type} chosen in the Add form
let importDraft = null;    // recipe parsed from a URL, awaiting save
let aiDraft = null;        // recipe generated in AI Kitchen, awaiting save

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

function setStatus(el, message, kind = '') {
  el.textContent = message;
  el.className = `status ${kind}`;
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

async function loadRecipes() {
  recipes = await api('/api/recipes');
  renderGrid();
}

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
    btn.addEventListener('click', async () => {
      const r = recipes.find((x) => x.id === btn.dataset.fav);
      await api(`/api/recipes/${r.id}`, {
        method: 'PUT',
        body: JSON.stringify({ favoriteOnly: true, favorite: !r.favorite }),
      });
      r.favorite = !r.favorite;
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
  $('#m-fav').addEventListener('click', async () => {
    await api(`/api/recipes/${r.id}`, {
      method: 'PUT',
      body: JSON.stringify({ favoriteOnly: true, favorite: !r.favorite }),
    });
    r.favorite = !r.favorite;
    $('#m-fav').textContent = r.favorite ? '♥ Favorited' : '♡ Favorite';
    renderGrid();
  });
  $('#m-edit').addEventListener('click', () => {
    closeModal();
    fillForm(r, r.id);
    showView('add');
  });
  $('#m-delete').addEventListener('click', async () => {
    if (!confirm(`Delete "${r.name}" from your book?`)) return;
    await api(`/api/recipes/${r.id}`, { method: 'DELETE' });
    closeModal();
    await loadRecipes();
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

$('#photo-input').addEventListener('change', () => {
  const file = $('#photo-input').files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    pendingPhoto = { data: reader.result.split(',')[1], type: file.type };
    $('#photo-preview').src = reader.result;
    $('#photo-preview').classList.remove('hidden');
    $('#photo-hint').classList.add('hidden');
  };
  reader.readAsDataURL(file);
});

$('#recipe-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const status = $('#add-status');
  setStatus(status, 'Saving…', 'busy');
  try {
    const payload = formValues();
    if (pendingPhoto) payload.photoUpload = pendingPhoto;
    else if (editingId) payload.photo = recipes.find((r) => r.id === editingId)?.photo || '';
    if (editingId) {
      await api(`/api/recipes/${editingId}`, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      await api('/api/recipes', { method: 'POST', body: JSON.stringify(payload) });
    }
    resetForm();
    await loadRecipes();
    showView('recipes');
  } catch (err) {
    setStatus(status, err.message, 'error');
  }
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
    const { recipe } = await api('/api/ai/complete', {
      method: 'POST',
      body: JSON.stringify({ name, ingredients: $('#f-ingredients').value }),
    });
    const keepPhoto = pendingPhoto; // don't lose a chosen photo
    fillForm({ ...recipe, photo: null }, editingId);
    pendingPhoto = keepPhoto;
    if (keepPhoto) {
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
  btn.disabled = true;
  setStatus(status, 'Reading the page…', 'busy');
  $('#import-preview').innerHTML = '';
  try {
    const { recipe, method } = await api('/api/import', {
      method: 'POST',
      body: JSON.stringify({ url: $('#import-url').value }),
    });
    importDraft = recipe;
    setStatus(
      status,
      method === 'ai' ? 'The AI read the page and found this recipe:' : 'Found it! Here is the recipe:',
      'ok'
    );
    renderDraft(
      '#import-preview',
      recipe,
      async () => {
        await api('/api/recipes', { method: 'POST', body: JSON.stringify(importDraft) });
        $('#import-preview').innerHTML = '';
        $('#import-url').value = '';
        setStatus(status, 'Saved to your book! 🎉', 'ok');
        await loadRecipes();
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
    const { recipe } = await api('/api/ai/create', {
      method: 'POST',
      body: JSON.stringify({
        ingredients: $('#ai-ingredients').value,
        ideas: $('#ai-ideas').value,
      }),
    });
    aiDraft = recipe;
    setStatus(status, 'Bon appétit! Here is your recipe — save it or tweak the inputs and try again.', 'ok');
    renderDraft(
      '#ai-preview',
      recipe,
      async () => {
        await api('/api/recipes', { method: 'POST', body: JSON.stringify(aiDraft) });
        $('#ai-preview').innerHTML = '';
        setStatus(status, 'Saved to your book! 🎉', 'ok');
        await loadRecipes();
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

async function loadSettings() {
  try {
    const s = await api('/api/settings');
    setStatus(
      $('#key-status'),
      s.hasKey ? `✓ API key configured ${s.keyPreview ? `(${s.keyPreview})` : ''} — AI features are on.`
               : 'No API key yet — AI features are off until you add one.',
      s.hasKey ? 'ok' : ''
    );
  } catch { /* non-fatal */ }
}

$('#settings-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  await api('/api/settings', {
    method: 'POST',
    body: JSON.stringify({ apiKey: $('#f-apikey').value }),
  });
  $('#f-apikey').value = '';
  await loadSettings();
});

/* ---------- boot ---------- */

loadRecipes();
loadSettings();
