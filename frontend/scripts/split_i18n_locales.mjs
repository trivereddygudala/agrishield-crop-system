import fs from 'fs';
import path from 'path';
import { pathToFileURL, fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const frontendDir = path.resolve(path.dirname(__filename), '..');
const loadMod = (rel) => import(pathToFileURL(path.join(frontendDir, rel)).href);

const { resources } = await loadMod('src/i18n/translations.js');
const { extendedResources } = await loadMod('src/i18n/extendedTranslations.js');
const { comprehensiveResources } = await loadMod('src/i18n/comprehensiveTranslations.js');
const { equipmentHubResources } = await loadMod('src/i18n/equipmentHubTranslations.js');
const { farmHubResources } = await loadMod('src/i18n/farmHubTranslations.js');
const { scanHubResources } = await loadMod('src/i18n/scanHubTranslations.js');
const { providerHubResources } = await loadMod('src/i18n/providerHubTranslations.js');
const { toolsHubResources } = await loadMod('src/i18n/toolsHubTranslations.js');
const { adminHubResources } = await loadMod('src/i18n/adminHubTranslations.js');
const { complete8LangParityResources } = await loadMod('src/i18n/complete8LangParity.js');

function deepMerge(target, source) {
  if (!target || typeof target !== 'object') target = {};
  if (!source || typeof source !== 'object') return target;
  for (const key of Object.keys(source)) {
    if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
      if (!target[key] || typeof target[key] !== 'object') target[key] = {};
      deepMerge(target[key], source[key]);
    } else {
      target[key] = source[key];
    }
  }
  return target;
}

const merged = JSON.parse(JSON.stringify(resources));
for (const bundle of [
  extendedResources,
  comprehensiveResources,
  equipmentHubResources,
  farmHubResources,
  scanHubResources,
  providerHubResources,
  toolsHubResources,
  adminHubResources,
  complete8LangParityResources,
]) {
  if (!bundle) continue;
  for (const [lang, domains] of Object.entries(bundle)) {
    if (merged[lang]) {
      if (!merged[lang].translation) merged[lang].translation = {};
      deepMerge(merged[lang].translation, domains);
    }
  }
}

const outDir = path.join(frontendDir, 'src', 'i18n', 'generated');
fs.mkdirSync(outDir, { recursive: true });

const LANGS = ['en', 'te', 'hi', 'ta', 'kn', 'ml', 'mr', 'or'];
for (const lang of LANGS) {
  const dict = merged[lang]?.translation || {};
  const filePath = path.join(outDir, `${lang}.js`);
  fs.writeFileSync(filePath, `export default ${JSON.stringify(dict)};\n`, 'utf8');
}

// Lightweight public landing slice for instant 0ms first-paint without loading dashboard dictionaries
const enDict = merged.en?.translation || {};
const landingEn = {
  landing: enDict.landing || {},
  nav: enDict.nav || {},
  common: enDict.common || {},
};
fs.writeFileSync(path.join(outDir, 'landing-en.js'), `export default ${JSON.stringify(landingEn)};\n`, 'utf8');

const summary = LANGS.map((l) => `${l}:${(fs.statSync(path.join(outDir, `${l}.js`)).size / 1024).toFixed(1)}KB`);
const landingKB = (fs.statSync(path.join(outDir, 'landing-en.js')).size / 1024).toFixed(1);
console.log(`Generated per-locale i18n chunks -> landing-en:${landingKB}KB | ${summary.join(', ')}`);
