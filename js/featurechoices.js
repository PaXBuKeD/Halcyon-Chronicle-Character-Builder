// One-off choices that a class or subclass feature asks for and that stay on the character sheet
import { norm } from './data.js';
// (found by scanning every feature for "choose ... of your choice" — v3.1 beta test).
// Stored in st.levels[i].fc[id] (array). Written to OTHER OPTIONS lines as "<line>: <option>" with the option's text as a note.
// Choices made in play (each Rage, each casting) are not here.
export const FEATURE_CHOICES = [
  { id: 'blessedStrikes', cls: 'Cleric', level: 7, feature: 'Blessed Strikes', options: ['Divine Strike', 'Potent Spellcasting'] },
  { id: 'elementalFury', cls: 'Druid', level: 7, feature: 'Elemental Fury', options: ['Potent Spellcasting', 'Primal Strike'] },
  { id: 'landType', cls: 'Druid', sub: 'Land', level: 3, feature: 'Circle of the Land Spells', line: 'Land', options: ['Arid', 'Polar', 'Temperate', 'Tropical'], note: 'เปลี่ยนได้ทุกครั้งที่จบ Long Rest (แก้ที่นี่แล้วอัปเดต Sheet)' },
  { id: 'aspectWilds', cls: 'Barbarian', sub: 'Wild Heart', level: 6, feature: 'Aspect of the Wilds', options: ['Owl', 'Panther', 'Salmon'], note: 'เปลี่ยนได้ทุกครั้งที่จบ Long Rest' },
  { id: 'stormEnv', cls: 'Barbarian', sub: 'Storm Herald', level: 3, feature: 'Storm Aura', line: 'Storm Aura', options: ['Desert', 'Sea', 'Tundra'], note: 'เปลี่ยนได้เมื่อได้ Level Barbarian' },
  { id: 'huntersPrey', cls: 'Ranger', sub: 'Hunter', level: 3, feature: "Hunter's Prey", options: ['Colossus Slayer', 'Horde Breaker'], note: 'เปลี่ยนได้ทุกครั้งที่จบ Short หรือ Long Rest' },
  { id: 'defensiveTactics', cls: 'Ranger', sub: 'Hunter', level: 7, feature: 'Defensive Tactics', options: ['Escape the Horde', 'Multiattack Defense'], note: 'เปลี่ยนได้ทุกครั้งที่จบ Short หรือ Long Rest' },
  { id: 'primalCompanion', cls: 'Ranger', sub: 'Beast Master', level: 3, feature: 'Primal Companion', line: 'Primal Companion', options: ['Beast of the Land', 'Beast of the Sea', 'Beast of the Sky'] },
  { id: 'drakeEssence', cls: 'Ranger', sub: 'Drakewarden', level: 3, feature: 'Draconic Gift', line: 'Draconic Essence', options: ['Acid', 'Cold', 'Fire', 'Lightning', 'Poison'] },
  { id: 'elementalAffinity', cls: 'Sorcerer', sub: 'Draconic', level: 6, feature: 'Elemental Affinity', options: ['Acid', 'Cold', 'Fire', 'Lightning', 'Poison'] },
  { id: 'deadThree', cls: 'Rogue', sub: 'Scion of the Three', level: 3, feature: 'Scion of the Three', line: 'Dead Three', options: ['Bane', 'Bhaal', 'Myrkul'] },
  { id: 'vestigeType', cls: 'Warlock', sub: 'Vestige', level: 3, feature: 'Vestige Companion', line: 'Vestige Companion', options: ['Celestial', 'Fiend', 'Undead'] },
  { id: 'primalSpirit', cls: 'Barbarian', sub: 'Primal Spirit', level: 3, feature: 'Path of the Primal Spirit', line: 'Primal Spirit', options: ['Primal Guardian', 'Primal Striker'] },
  { id: 'graftedPower', cls: 'Druid', sub: 'Symbiosis', level: 3, feature: 'Grafted Powers', options: ['Bear Back', 'Deer Head', 'Goat Hooves'] },
  { id: 'wrathEmotion', cls: 'Barbarian', sub: 'Wrathful Dead', level: 3, feature: 'Final Night Catharsis', line: 'Catharsis', options: ['Hate', 'Jealousy', 'Terror'] },
  { id: 'manifestBlow', cls: 'Monk', sub: 'Living Weapon', level: 6, feature: 'Manifest Blow', options: ['Forged Heart', 'Nightmare Shroud', "Traveler's Blade", 'Weretouched'] },
  // spells already in the spellbook (options come from the book)
  { id: 'spellMastery', cls: 'Wizard', level: 18, feature: 'Spell Mastery', count: 2, book: [1, 2], labels: ['Level 1', 'Level 2'] },
  { id: 'signatureSpells', cls: 'Wizard', level: 20, feature: 'Signature Spells', count: 2, book: [3, 3], labels: ['Level 3', 'Level 3'] },
];

// Druid (Circle of the Land, 2024) spells by land type, from the feature's own tables
export function landSpells(db, sc, land, druidLevel) {
  if (!sc || !land) return [];
  const f = [...(db.subclassFeature?.values?.() || [])].find((x) => x.name === 'Circle of the Land Spells' && x.subclassShortName === sc.shortName && x.subclassSource === sc.source);
  const t = (f?.entries || []).find((e) => e?.type === 'table' && new RegExp(`^${land}`, 'i').test(e.caption || ''));
  const out = [];
  for (const r of t?.rows || []) {
    const lvl = +r[0]; if (lvl > druidLevel) continue;
    for (const m of String(r[1]).matchAll(/\{@spell ([^|}]+)/g)) out.push({ level: lvl, name: m[1] });
  }
  return out;
}

const subOk = (def, sc) => !def.sub || [sc?._camp?.shortName, sc?._camp?.sheet, sc?.shortName, sc?.name].some((n) => n && n.toLowerCase().includes(def.sub.toLowerCase()));
export function choicesAt(row, sc) {
  return FEATURE_CHOICES.filter((c) => c.cls === row.clsName && c.level === row.classLevel && subOk(c, sc));
}
// options per pick: [[...], [...]] (one list per pick)
export function choiceOptions(def, d, db) {
  if (!def.book) return Array.from({ length: def.count || 1 }, () => def.options);
  const sc = d.spellcasting?.find((c) => c.cls === def.cls);
  const book = [...(sc?.chosen?.book || []), ...(d.grants || []).filter((g) => g.owner === def.cls && g.toBook).flatMap((g) => g.picked || [])];
  return def.book.map((lvl) => book.filter((n) => db.spellByName?.get(norm(n))?.level === lvl));
}
export const lineOf = (def, v) => `${def.line || def.feature}: ${v}`;
