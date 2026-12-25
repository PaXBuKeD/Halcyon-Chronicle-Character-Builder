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
  { id: 'streetSavvy', cls: 'Druid', sub: 'City', level: 3, feature: 'Street Savvy', options: ['Acrobatics', 'History', 'Intimidation', 'Investigation', 'Persuasion', 'Stealth'], note: 'เปลี่ยนได้ทุกครั้งที่จบ Long Rest' },
  { id: 'bestialSoul', cls: 'Barbarian', sub: 'Beast', level: 6, feature: 'Bestial Soul', options: ['Climbing', 'Jumping', 'Swimming'], note: 'เปลี่ยนได้ทุกครั้งที่จบ Short หรือ Long Rest' },
  { id: 'northlands', cls: 'Fighter', sub: 'Viking', level: 10, feature: 'Call of the Northlands', options: ['Dragonslayer', 'Hardy Swimmer', 'Inured to Cold', 'Trollslayer'], note: 'เปลี่ยนได้ทุกครั้งที่จบ Long Rest' },
  { id: 'occultPresence', cls: 'Wizard', sub: 'Occultist', level: 10, feature: 'Occult Presence', options: ['Alien Consciousness', 'Cosmic Resistance', 'Spatial Domination'], note: 'เปลี่ยนได้ทุกครั้งที่จบ Long Rest' },
  { id: 'wrathEmotion', cls: 'Barbarian', sub: 'Wrathful Dead', level: 3, feature: 'Final Night Catharsis', line: 'Catharsis', options: ['Hate', 'Jealousy', 'Terror'] },
  { id: 'manifestBlow', cls: 'Monk', sub: 'Living Weapon', level: 6, feature: 'Manifest Blow', options: ['Forged Heart', 'Nightmare Shroud', "Traveler's Blade", 'Weretouched'] },
  { id: 'swordsStyle', cls: 'Bard', sub: 'Swords', level: 3, feature: 'Fighting Style (College of Swords)', line: 'Fighting Style', options: ['Dueling', 'Two-Weapon Fighting'] },
  { id: 'bloodTies', cls: 'Sorcerer', sub: 'Wretched', level: 3, feature: 'Blood Ties', options: ['Fey', 'Fiend', 'Undead'] },
  { id: 'wretchedCurse', cls: 'Sorcerer', sub: 'Wretched', level: 3, feature: 'Wretched Curse', options: ['Hulking', 'Nocturnal', 'Plaguebearer'] },
  { id: 'fracturedMask', cls: 'Barbarian', sub: 'Fractured', level: 3, feature: 'Mask of Civility', options: ["Artisan's Tools", 'Language'], note: 'แล้วเลือก Tool หรือภาษาด้านล่าง' },
  // these two pick which of the subclass's spell lists the character gets (the subclass's additionalSpells option)
  { id: 'divineAffinity', cls: 'Sorcerer', sub: 'Divine Soul', level: 3, feature: 'Divine Magic', line: 'Divine Affinity', options: ['Good', 'Evil', 'Law', 'Chaos', 'Neutrality'], spellOption: true },
  { id: 'genieKind', cls: 'Warlock', sub: 'Genie', level: 3, feature: "Genie's Vessel", line: 'Genie Kind', options: ['Dao', 'Djinni', 'Efreeti', 'Marid'], spellOption: true },
  { id: 'vestigeSpells', cls: 'Warlock', sub: 'Vestige', level: 3, feature: 'Vestige Spells', line: 'Vestige Spells', options: ['Life Domain', 'Light Domain', 'Trickery Domain', 'War Domain'], spellOption: true },
  { id: 'harvestAspect', cls: 'Cleric', sub: 'Harvest', level: 3, feature: 'Harvest Domain Spells', line: 'Harvest Aspect', options: ['Sowing', 'Growing', 'Reaping'], spellOption: true, note: 'เปลี่ยนได้ทุกครั้งที่จบ Short หรือ Long Rest' },
  // Daemonologist (R08): the leveled spells of both sides go into the spellbook; the side picked gives its cantrip, always prepared
  { id: 'daemonSide', cls: 'Wizard', sub: 'Daemonologist', level: 3, feature: 'Fair and Foul', line: 'Fair and Foul', options: ['Arch Daemon', 'Arch Seraph'], note: 'เปลี่ยนได้ทุกครั้งที่จบ Long Rest / Spell ของทั้งสองฝ่ายลงตำราเวทให้เอง ส่วน Cantrip ของฝ่ายที่เลือกเตรียมไว้ตลอดและไม่นับจำนวน (R08)' },
  // World of Warcraft optional class features: replace a PHB'24 feature when picked (left empty = the PHB'24 feature)
  { id: 'wowTotems', cls: 'Barbarian', level: 3, feature: 'Primal Knowledge หรือ Totems (WoW)', optional: true, replaces: 'Primal Knowledge', options: ['Totems'] },
  { id: 'wowPet', cls: 'Ranger', sub: 'Beast Master', level: 6, feature: 'Roving หรือ Pet Specialization (WoW)', optional: true, replaces: 'Roving', line: 'Pet Specialization', options: ['Cunning', 'Ferocity', 'Tenacity'] },
  // Kensei Weapons: two kinds at 3, one more at 6, 11 and 17 (no Heavy or Special weapons; Longbow allowed)
  { id: 'kensei3', cls: 'Monk', sub: 'Kensei', level: 3, feature: 'Kensei Weapons', line: 'Kensei Weapon', count: 2, weapons: true },
  { id: 'kensei6', cls: 'Monk', sub: 'Kensei', level: 6, feature: 'Kensei Weapons', line: 'Kensei Weapon', weapons: true },
  { id: 'kensei11', cls: 'Monk', sub: 'Kensei', level: 11, feature: 'Kensei Weapons', line: 'Kensei Weapon', weapons: true },
  { id: 'kensei17', cls: 'Monk', sub: 'Kensei', level: 17, feature: 'Kensei Weapons', line: 'Kensei Weapon', weapons: true },
  // Resistance until the next rest: the sheet reads the type from the line
  { id: 'fiendishRes', cls: 'Warlock', sub: 'Fiend', level: 10, feature: 'Fiendish Resilience', options: ['Acid', 'Bludgeoning', 'Cold', 'Fire', 'Lightning', 'Necrotic', 'Piercing', 'Poison', 'Psychic', 'Radiant', 'Slashing', 'Thunder'], note: 'เปลี่ยนได้ทุกครั้งที่จบ Short หรือ Long Rest' },
  { id: 'weaveElements', cls: 'Ranger', sub: 'Primordial Archer', level: 7, feature: 'Weave the Elements', options: ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'], note: 'เปลี่ยนได้ทุกครั้งที่จบ Long Rest' },
  // a saving throw proficiency the character already has: another one instead. Written into the feature's own line ("Iron Mind (Charisma)"), the sheet ticks the save from the bracket
  { id: 'courtierSave', cls: 'Fighter', sub: 'Samurai', level: 7, feature: 'Elegant Courtier', options: ['Intelligence', 'Charisma'], dupSave: 'wis', inline: true, note: 'มี Wisdom saving throw อยู่แล้ว เลือกอย่างอื่นแทน' },
  { id: 'ironMindSave', cls: 'Ranger', sub: 'Gloom Stalker', level: 7, feature: 'Iron Mind', options: ['Intelligence', 'Charisma'], dupSave: 'wis', inline: true, note: 'มี Wisdom saving throw อยู่แล้ว เลือกอย่างอื่นแทน' },
  { id: 'unfetteredSave', cls: 'Cleric', sub: 'Knowledge', level: 6, feature: 'Unfettered Mind', options: ['Strength', 'Dexterity', 'Constitution', 'Wisdom', 'Charisma'], dupSave: 'int', inline: true, note: 'มี Intelligence saving throw อยู่แล้ว เลือกอย่างอื่นแทน' },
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
  return FEATURE_CHOICES.filter((c) => c.cls === row.clsName && c.level === row.classLevel && subOk(c, sc) && (!c.dupSave || row.saveDup));
}
// options per pick: [[...], [...]] (one list per pick)
export function choiceOptions(def, d, db) {
  if (def.weapons) return Array.from({ length: def.count || 1 }, () => kenseiWeapons(db));
  if (!def.book) return Array.from({ length: def.count || 1 }, () => def.options);
  const sc = d.spellcasting?.find((c) => c.cls === def.cls);
  const book = [...(sc?.chosen?.book || []), ...(d.grants || []).filter((g) => g.owner === def.cls && g.toBook).flatMap((g) => g.picked || [])];
  return def.book.map((lvl) => book.filter((n) => db.spellByName?.get(norm(n))?.level === lvl));
}
export const lineOf = (def, v) => (def.inline ? `${def.feature} (${v})` : def.replaces && !def.line ? v : `${def.line || def.feature}: ${v}`);
// the PHB'24 feature a picked optional replacement takes the place of (Totems -> Primal Knowledge)
export function replacedFeatures(st) {
  const out = new Set();
  for (const lv of st.levels || []) for (const def of FEATURE_CHOICES) if (def.replaces && def.cls === lv.cls && (lv.fc?.[def.id] || []).filter(Boolean).length) out.add(`${def.cls}|${def.replaces}`);
  return out;
}

// Simple and Martial weapons without Heavy or Special (Longbow allowed): Kensei Weapons
function kenseiWeapons(db) {
  const prop = (x) => (x.property || []).map((p) => String(typeof p === 'string' ? p : p.uid || '').split('|')[0]);
  const out = new Set();
  for (const x of db.items || []) {
    // PHB'24 weapons only: firearms from the DMG or partner books (Valda's Assault Rifle...) carry special rules
    if (x.source !== 'XPHB' || x.firearm || !['simple', 'martial'].includes(x.weaponCategory) || (x.rarity && x.rarity !== 'none') || x.age || /\+\d/.test(x.name)) continue;
    const p = prop(x); if ((p.includes('H') && x.name !== 'Longbow') || p.includes('S')) continue;
    out.add(x.name);
  }
  return [...out].sort();
}
// Spells an option of such a choice gives at a class level: [name] (Circle of the Land reads its own table)
export function optionSpells(db, sc, def, v, lvl) {
  if (def.id === 'landType') return landSpells(db, sc, v, lvl).map((s) => s.name);
  const o = (sc?.additionalSpells || []).find((x) => x.name && norm(x.name) === norm(v)); const out = [];
  for (const kind of ['known', 'prepared', 'innate']) for (const [l, list] of Object.entries(o?.[kind] || {})) if (+l <= lvl) for (const s of [].concat(list)) if (typeof s === 'string') out.push(db.spellByName?.get(norm(s.split(/[|#]/)[0]))?.name || s.split(/[|#]/)[0]);
  return out;
}
// Daemonologist: { side, other, book: [{name, level}] leveled spells of both sides, cantrips: of the side picked, off: leveled spells of the other side (can't be prepared) }
export function daemonSpells(db, sc, side, lvl) {
  const def = FEATURE_CHOICES.find((c) => c.id === 'daemonSide'); const of = (v) => optionSpells(db, sc, def, v, lvl); const cantrip = (n) => db.spellByName?.get(norm(n))?.level === 0;
  const other = def.options.find((o) => o !== side);
  return { side, other: side ? other : '', book: def.options.flatMap((v) => of(v).filter((n) => !cantrip(n)).map((name) => ({ name, level: [3, 5, 7, 9].find((l) => optionSpells(db, sc, def, v, l).includes(name)) || 3 }))), cantrips: side ? of(side).filter(cantrip) : [], off: side ? of(other).filter((n) => !cantrip(n)) : [] };
}
// The option a subclass's spell list follows (Divine Soul affinity, Genie kind), from the level where it was picked
export function subSpellOption(st, cls) {
  for (const lv of st.levels || []) {
    if (lv.cls !== cls) continue;
    for (const def of FEATURE_CHOICES.filter((c) => c.spellOption && c.cls === cls)) { const v = lv.fc?.[def.id]?.[0]; if (v) return v; }
  }
  return null;
}

// ---------- feats: choices their data or text asks for that the rest of the web does not ----------
// Kept in the feat's choices.x[id] (array); written to OTHER OPTIONS as line(v).
const cap = (s) => String(s).replace(/\b\w/g, (c) => c.toUpperCase());
const SCHOOLS = ['Abjuration', 'Conjuration', 'Divination', 'Enchantment', 'Evocation', 'Illusion', 'Necromancy', 'Transmutation'];
const FEAT_TEXT = {
  'Elemental Adept': { id: 'element', label: 'ชนิดความเสียหาย', options: ['Acid', 'Cold', 'Fire', 'Lightning', 'Thunder'] },
  'Boon of Magic School Mastery': { id: 'school', label: 'สำนักเวท', options: SCHOOLS },
};
export function featChoiceDefs(fd, db) {
  if (!fd) return [];
  const out = [];
  // Resistance to a damage type of your choice (Infernal Pact, Portal Jumper, Boon of Energy Resistance...)
  for (const r of fd.resist || []) if (r.choose?.from) out.push({ id: 'resist', label: 'Resistance', count: r.choose.count || 1, options: r.choose.from.map(cap), line: (v) => `${fd.name}: ${v} Resistance` });
  // Maneuvers / Metamagic from the feat (Martial Adept, Metamagic Adept)
  for (const p of fd.optionalfeatureProgression || []) {
    const n = +(p.progression?.['*'] ?? Object.values(p.progression || {})[0]) || 1;
    const opts = (db.campaign?.otherOptions || []).filter((o) => (o.featureType || []).some((t) => (p.featureType || []).includes(t)));
    out.push({ id: `opt:${p.name}`, label: p.name, count: n, options: opts.map((o) => o.sheet), line: (v) => v });
  }
  // one of the feat's versions (Strike of the Giants). Versions that are spell lists (Magic Initiate)
  // are already picked with the feat's spell list (variant / spellOption), so they are not asked again.
  const namedSpells = (fd.additionalSpells || []).filter((a) => a.name).length > 1;
  if (fd._versions?.length && !namedSpells) {
    const names = fd._versions.map((v) => String(v.name || '').split(';').pop().trim()).filter(Boolean);
    if (names.length > 1) out.push({ id: 'version', label: 'แบบ', count: 1, options: names, line: (v) => `${fd.name}: ${v}` });
  }
  // text-only choices
  const t = FEAT_TEXT[fd.name];
  if (t) out.push({ ...t, count: 1, line: (v) => `${fd.name}: ${v}` });
  // "an augmentation of your choice from the options below" (Altered): the named entries
  if (/of your choice from the options below/i.test(JSON.stringify(fd.entries || []))) {
    const names = (fd.entries || []).filter((e) => e?.type === 'entries' && e.name).map((e) => e.name);
    if (names.length > 1) out.push({ id: 'option', label: 'ตัวเลือก', count: 1, options: names, line: (v) => `${fd.name}: ${v}` });
  }
  return out;
}
// Expertise a feat gives in a skill you are proficient in (Skill Expert, Prodigy, Boon of Skill...)
export const featExpertiseCount = (fd) => (fd?.expertise || []).reduce((n, e) => n + (+e.anyProficientSkill || 0), 0);
