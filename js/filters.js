// Filter values for the pickers (Species / Background / Feat), and the include / exclude matching.
// A picker item carries f: { Facet: value | [values] }; the filter panel builds its sections from them.

const cap = (s) => String(s).replace(/(^|[\s(/-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
const DMG = ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'];
const dmgList = (arr) => [...new Set((arr || []).flatMap((x) => (typeof x === 'string' ? [x] : x?.choose?.from || [])))].filter((x) => DMG.includes(x)).map(cap);

// Species: traits from the race and every version of it
export function speciesTraits(races) {
  const t = new Set(); const res = new Set(); const imm = new Set();
  for (const r of races.filter(Boolean)) {
    if (r.darkvision) t.add(r.darkvision >= 120 ? 'Superior Darkvision' : 'Darkvision');
    if (r.speed?.fly) t.add('บินได้');
    if (r.speed?.swim) t.add('ว่ายน้ำ');
    if (r.speed?.climb) t.add('ปีนป่าย');
    const walk = typeof r.speed === 'number' ? r.speed : r.speed?.walk;
    if (walk > 30) t.add('เดินเร็ว (เกิน 30 ft.)');
    if (r.additionalSpells) t.add('ได้ Spell');
    if (r.skillProficiencies) t.add('Skill Proficiency');
    if (r.toolProficiencies) t.add('Tool Proficiency');
    if (r.weaponProficiencies) t.add('Weapon Proficiency');
    if (r.feats) t.add('ได้ Feat');
    if (r.resist) t.add('Damage Resistance');
    if (r.immune || r.conditionImmune) t.add('Immunity');
    for (const x of r.traitTags || []) if (!/Proficiency$/.test(x)) t.add(x);
    dmgList(r.resist).forEach((x) => res.add(x));
    dmgList(r.immune).forEach((x) => imm.add(x));
  }
  return { Trait: [...t], Resistance: [...res], Immunity: [...imm] };
}

// Background: tools and languages it gives
const ANY_TOOL = { anyArtisansTool: "Artisan's Tools (เลือก)", anyMusicalInstrument: 'Musical Instrument (เลือก)', anyGamingSet: 'Gaming Set (เลือก)', any: 'Tool อะไรก็ได้', choose: 'เลือกจากรายการ' };
export function backgroundTools(bg) {
  const out = new Set();
  for (const o of bg?.toolProficiencies || []) for (const [k, v] of Object.entries(o)) {
    if (ANY_TOOL[k]) out.add(ANY_TOOL[k]);
    else if (v) out.add(cap(k.split('|')[0]));
  }
  return [...out];
}
export function backgroundLangs(bg) {
  const out = new Set();
  for (const o of bg?.languageProficiencies || []) for (const [k, v] of Object.entries(o)) {
    if (/^any/.test(k) || k === 'choose') out.add('ภาษาอะไรก็ได้');
    else if (v) out.add(cap(k));
  }
  return out.size ? [...out] : ['ไม่ได้ภาษา'];
}

// Feat: category and what its prerequisite asks for
const CAT = { O: 'Origin', G: 'General', FS: 'Fighting Style', 'FS:P': 'Fighting Style', 'FS:R': 'Fighting Style', EB: 'Epic Boon', D: 'Dragonmark', DG: 'Dark Gift', KF: 'Kindred / อื่น ๆ', PPact: 'Planar Pact' };
export function featCategory(fd) {
  const c = [].concat(fd?.category || []).map((x) => CAT[x] || x);
  return c.length ? [...new Set(c)] : ['ไม่มีหมวด'];
}
export function featPrereqs(fd) {
  const out = new Set();
  for (const p of fd?.prerequisite || []) {
    if (p.level) out.add(`Level ${typeof p.level === 'number' ? p.level : p.level.level}+`);
    if (p.ability) out.add('Ability Score');
    if (p.spellcasting || p.spellcasting2020 || p.spellcastingFeature) out.add('ร่าย Spell ได้');
    if (p.race) out.add('เฉพาะบาง Species');
    if (p.feat) out.add('ต้องมี Feat อื่น');
    if (p.proficiency) out.add('Proficiency');
    if (p.feature) out.add('Class Feature');
    if (p.background) out.add('เฉพาะบาง Background');
    if (p.campaign) out.add('เฉพาะ Setting');
    if (p.other || p.otherSummary) out.add('อื่น ๆ');
  }
  return out.size ? [...out] : ['ไม่มีเงื่อนไข'];
}

// sel: { facet: { value: 1 (want) | -1 (don't want) } }. Within a facet: has any wanted value, and no unwanted one.
// Facets together: every facet must pass.
// modes: { facet: 'and' | 'or' }. 'and' = must have every blue value, 'or' = at least one.
export function passes(vals, sel, modes = {}) {
  for (const [facet, m] of Object.entries(sel)) {
    const want = Object.keys(m).filter((v) => m[v] === 1); const no = Object.keys(m).filter((v) => m[v] === -1);
    const have = vals(facet).map(String);
    if (want.length && !(modes[facet] === 'and' ? want.every((v) => have.includes(v)) : want.some((v) => have.includes(v)))) return false;
    if (no.some((v) => have.includes(v))) return false;
  }
  return true;
}
export const nextState = (s) => (s === 1 ? -1 : s === -1 ? 0 : 1);
export const activeCount = (sel) => Object.values(sel).reduce((t, m) => t + Object.values(m).filter(Boolean).length, 0);
