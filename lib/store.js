// Simple JSON-file storage for recipes and settings.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, '..', 'data');
const RECIPES_FILE = path.join(DATA_DIR, 'recipes.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');

function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  ensureDataDir();
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}

function listRecipes() {
  return readJson(RECIPES_FILE, []);
}

function getRecipe(id) {
  return listRecipes().find((r) => r.id === id) || null;
}

function saveRecipe(recipe) {
  const recipes = listRecipes();
  const now = new Date().toISOString();
  if (recipe.id) {
    const i = recipes.findIndex((r) => r.id === recipe.id);
    if (i === -1) return null;
    recipes[i] = { ...recipes[i], ...recipe, updatedAt: now };
    writeJson(RECIPES_FILE, recipes);
    return recipes[i];
  }
  const created = {
    id: crypto.randomUUID(),
    favorite: false,
    ...recipe,
    createdAt: now,
    updatedAt: now,
  };
  recipes.unshift(created);
  writeJson(RECIPES_FILE, recipes);
  return created;
}

function deleteRecipe(id) {
  const recipes = listRecipes();
  const remaining = recipes.filter((r) => r.id !== id);
  if (remaining.length === recipes.length) return false;
  writeJson(RECIPES_FILE, remaining);
  return true;
}

function getSettings() {
  return readJson(SETTINGS_FILE, {});
}

function saveSettings(patch) {
  const settings = { ...getSettings(), ...patch };
  writeJson(SETTINGS_FILE, settings);
  return settings;
}

module.exports = {
  listRecipes,
  getRecipe,
  saveRecipe,
  deleteRecipe,
  getSettings,
  saveSettings,
};
