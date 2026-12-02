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

const LANGS = ['en', 'te', 'hi', 'ta', 'kn', 'ml', 'mr', 'or'];
function getByPath(obj, dotKey) {
  let cur = obj;
  for (const p of dotKey.split('.')) {
    if (cur && typeof cur === 'object' && p in cur) cur = cur[p];
    else return undefined;
  }
  return cur;
}

const uiKeys = new Set();
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'i18n') continue;
      walk(full);
    } else if (/\.(js|jsx)$/.test(entry.name)) {
      const code = fs.readFileSync(full, 'utf8');
      const regex = /\b(?:i18n\.)?t\(\s*(['"])([a-zA-Z0-9_.-]+)\1/g;
      let m;
      while ((m = regex.exec(code)) !== null) uiKeys.add(m[2]);
    }
  }
}
walk(path.join(frontendDir, 'src'));

const TECH_ONLY_RE = /^(AgriShield(\s+AI)?|WiFi|Bluetooth|OTP|UPI|GPS|PDF|CSV|QR|AI|ML|IoT|ESP32|OTA|NPK|API|WS|REST|HTTP|SMS|WhatsApp|Gmail|YouTube|PhonePe|GPay|APMC|KCC|PM-KISAN|PMFBY|ICAR|PyTorch|Supabase|MongoDB(\s+Atlas)?|MicroSD|SD|ESC|Ctrl\s*K|N\/A|Active|Offline|\d+[%A-Za-z0-9/+\s.-]*)$/i;

let totalMissing = 0;
let totalPlaceholdersBroken = 0;

console.log(`=== AgriShield 8-Language Parity Report (${uiKeys.size} UI keys) ===`);
for (const lang of LANGS) {
  const dict = merged[lang]?.translation || {};
  const enDict = merged.en?.translation || {};
  let missing = 0;
  let sameAsEn = 0;
  let brokenVars = 0;
  const missingList = [];

  for (const key of uiKeys) {
    const val = getByPath(dict, key);
    const enVal = getByPath(enDict, key);
    if (val === undefined || val === '') {
      missing++;
      if (missingList.length < 5) missingList.push(key);
    } else if (lang !== 'en' && typeof val === 'string' && typeof enVal === 'string') {
      if (val.trim() === enVal.trim() && !TECH_ONLY_RE.test(enVal.trim()) && /[a-zA-Z]{2,}/.test(enVal)) {
        sameAsEn++;
      }
      const enVars = (enVal.match(/\{\{[^}]+\}\}/g) || []).sort();
      const lVars = (val.match(/\{\{[^}]+\}\}/g) || []).sort();
      if (enVars.length > 0 && enVars.some((v) => !lVars.includes(v))) {
        brokenVars++;
      }
    }
  }

  totalMissing += missing;
  totalPlaceholdersBroken += brokenVars;
  console.log(`  ${lang.toUpperCase()}: coverage=${uiKeys.size - missing}/${uiKeys.size}, missing=${missing}, untranslated_non_tech=${sameAsEn}, broken_vars=${brokenVars}${missingList.length ? ' sample=' + missingList.join(',') : ''}`);
}

if (totalMissing > 0) {
  console.error(`\nPARITY CHECK FAILED: ${totalMissing} missing keys across languages.`);
  process.exit(1);
}
console.log(`\n100% 8-LANGUAGE COVERAGE PASSED across all ${uiKeys.size} UI keys! (Broken vars: ${totalPlaceholdersBroken})`);
