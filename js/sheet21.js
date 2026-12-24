// Payload for the campaign copy of GSheet 2.1 (character creation only).
// The web writes only the sheet's input cells; the sheet's own formulas work out modifiers, saves, skills, AC, HP,
// spell slots and attacks from them and from its data tabs (Race / Class / Attack / Gear Info).
// Cells a formula sits in are never written (the sheet's import menu also skips them).
import { buildSheetPayload, featureNotes } from './sheet.js';
import { START5 } from './magicitems.js';
import { ABIL_FULL } from './rules.js';
import { featureGroups, layoutFeatures, defenses } from './sheetv4.js';


// v2.1 cells the template has formulas in (the web must not write them)
const FORMULA_CELLS = /^(AL6|H14|C1[358]|C2[0358]|C3[0358]|C40|H1[7-9]|H2[0-2]|I1[7-9]|I2\d|I3\d|I4[0-2]|R12|U16|V12|Z12|R25|C45|C5[12]|R57|Y3[2-6]|AC3[2-6]|U91|AB91|AI91|AK101|E107|AK113|E119|AK124|E129|AK134|E138|AK142)$/;

const low = (s) => String(s || '').toLowerCase();

export function build21Payload(db, st, d, equip) {
  const p = buildSheetPayload(db, st, d, equip);
  const v = { ...p.cells['v2.1'] };
  const notes = { ...(p.notes['v2.1'] || {}) };
  const styles = { ...(p.styles['v2.1'] || {}) };
  const cfg = p.cells.Engine || {};

  // lines of the v3 FEATS / OTHER OPTIONS menus (AC60–AC84): kept for the sheet's formula hooks, then replaced by the feature list
  const lines = [];
  for (let r = 59; r <= 84; r++) if (v[`AC${r}`]) lines.push(String(v[`AC${r}`]));
  for (const k of Object.keys(v)) if (/^(C|P|AC)(59|6\d|7\d|8[0-4])$/.test(k)) delete v[k];
  for (const k of Object.keys(notes)) if (/^(C|P|AC)(59|6\d|7\d|8[0-4])$/.test(k)) delete notes[k];
  for (const k of Object.keys(styles)) if (/^(C|P|AC)(59|6\d|7\d|8[0-4])$/.test(k)) delete styles[k];

  // the campaign has no XP: the sheet adds up the class levels in T5 (AL6); AE7 is the DOWNTIME box
  delete v.AL6; delete v.AE7;
  if (d.level >= 5 && st.start5) v.AE7 = START5.dt;
  const invNotes = { ...(p.notes.Inventory || {}) }; delete invNotes.D12; // the 40 DT has its own box now
  v.AQ4 = '2.1';

  // feature list C59:AC84: plain names Avrae can match, grouped under headers (bold, set by the import menu)
  const lay = layoutFeatures(featureGroups(db, st, d));
  const fnotes = featureNotes(db, st, d);
  for (const [a1, t] of Object.entries(lay.cells)) {
    v[a1] = t;
    if (lay.headers.includes(a1)) styles[a1] = 'header';
    else { const k = (x) => String(x).toLowerCase().replace(/[^a-z0-9]/g, ''); const n = fnotes[k(t)] || fnotes[k(String(t).replace(/\s*\([^)]*\)$/, ''))]; if (n) notes[a1] = n; }
  }

  // hooks the sheet's formulas read (hidden AR60:AR62): feats, invocations, fighting styles
  const feats = new Set(); const inv = new Set(); const fs = new Set();
  for (const f of d.feats || []) (f.fs ? fs : feats).add(low(f.name));
  if (cfg.C11) feats.add(low(cfg.C11));
  if (cfg.C16) feats.add(low(cfg.C16));
  for (const l of lines) {
    const m = /^(feat|invocation|fighting style):\s*(.+)$/i.exec(l);
    if (!m) continue;
    ({ feat: feats, invocation: inv, 'fighting style': fs })[low(m[1])].add(low(m[2]));
  }
  for (const o of d.optionals || []) if (/invocation/i.test(o.name || '')) for (const x of o.chosen || []) inv.add(low(String(x).replace(/^[^:]+:\s*/, '')));
  v.AR60 = [...feats].filter(Boolean).map((x) => `feat: ${x}`).join(' ');
  v.AR61 = [...inv].filter(Boolean).map((x) => `invocation: ${x}`).join(' ');
  // the sheet looks for the word "defense": Prone Defense must not count as Defense (+1 AC)
  v.AR62 = [...fs].filter((x) => x && !(/defense/.test(x) && x !== 'defense')).map((x) => `fighting style: ${x}`).join(' ');

  // how many languages the web gave (R45 Common + R46:R56): the sheet's "SELECT n MORE / TOO MANY" hint (R57) counts against it
  v.AS57 = 1 + [...Array(11).keys()].filter((i) => v[`R${46 + i}`]).length;

  for (const k of Object.keys(v)) if (FORMULA_CELLS.test(k)) delete v[k];

  // resistances / immunities / vulnerabilities from species and feats (Infernal Pact: fire): the sheet's Additional!T69/AB69/AI69
  // read them from text in Additional!AR80 (added into its AR79 list)
  const def = defenses(db, st, d);
  const add = { ...p.cells.Additional };
  // ability scores: the sheet adds Primal Champion (Barbarian 20) to STR and CON by itself and stops every other score at 20.
  // A higher score (Epic Boon, Body and Mind) is given as text its score formulas read
  const over = [];
  for (const [a, cell] of Object.entries({ str: 'C16', dex: 'C21', con: 'C26', int: 'C31', wis: 'C36', cha: 'C41' })) {
    const t = d.ab[a]; const own = t.top && (a === 'str' || a === 'con');
    if (own) v[cell] = t.total - t.top;
    if (t.total > (own ? 24 : 20)) over.push(`${ABIL_FULL[a].toLowerCase()} score changes to ${t.total}`);
  }
  const dtext = [...def.resist.map((x) => `resistance to ${x.toLowerCase()} damage`), ...def.immune.map((x) => `immunity to ${x.toLowerCase()} damage`), ...def.vuln.map((x) => `vulnerability to ${x.toLowerCase()} damage`), ...over];
  if (dtext.length) add.AR80 = dtext.join('~');

  const issues = [];
  if (lay.overflow.length) issues.push(`Feature เกินช่องในชีท: ${lay.overflow.join(', ')}`);
  // Hulking: the 2.1 template's Max HP (U16) adds it from the feature line "Wretched Curse: Hulking"
  return {
    ...p, sheet: '2.1', featureNotes: {},
    cells: { 'v2.1': v, Additional: add, Inventory: p.cells.Inventory },
    notes: { 'v2.1': notes, Additional: p.notes.Additional, Inventory: invNotes },
    styles: { 'v2.1': styles, Additional: p.styles.Additional },
    overflow: [], issues21: issues,
  };
}
