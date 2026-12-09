// Payload for the campaign copy of GSheet 2.1 (character creation only).
// The web writes only the sheet's input cells; the sheet's own formulas work out modifiers, saves, skills, AC, HP,
// spell slots and attacks from them and from its data tabs (Race / Class / Attack / Gear Info).
// Cells a formula sits in are never written (the sheet's import menu also skips them).
import { buildSheetPayload, featureNotes } from './sheet.js';
import { featureGroups, layoutFeatures } from './sheetv4.js';

// XP at the start of each level: the sheet works out the level (AL6) from the XP in AE7
export const XP = [0, 0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000];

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

  // the sheet's level comes from XP
  delete v.AL6; v.AE7 = XP[Math.min(20, Math.max(1, d.level))];
  v.AQ4 = '2.1';

  // feature list C59:AC84: plain names Avrae can match, grouped under headers (bold, set by the import menu)
  const lay = layoutFeatures(featureGroups(db, st, d));
  const fnotes = featureNotes(db, st, d);
  for (const [a1, t] of Object.entries(lay.cells)) {
    v[a1] = t;
    if (lay.headers.includes(a1)) styles[a1] = 'header';
    else { const n = fnotes[String(t).toLowerCase().replace(/[^a-z0-9]/g, '')]; if (n) notes[a1] = n; }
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
  v.AR62 = [...fs].filter(Boolean).map((x) => `fighting style: ${x}`).join(' ');

  for (const k of Object.keys(v)) if (FORMULA_CELLS.test(k)) delete v[k];

  const issues = [];
  if (lay.overflow.length) issues.push(`Feature เกินช่องในชีท: ${lay.overflow.join(', ')}`);
  if (cfg.C21) issues.push(`Hulking: Sheet ไม่บวก Max HP +${cfg.C21} ให้ (แจ้ง DM)`);
  return {
    ...p, sheet: '2.1', featureNotes: {},
    cells: { 'v2.1': v, Additional: p.cells.Additional, Inventory: p.cells.Inventory },
    notes: { 'v2.1': notes, Additional: p.notes.Additional, Inventory: p.notes.Inventory },
    styles: { 'v2.1': styles, Additional: p.styles.Additional },
    overflow: [], issues21: issues,
  };
}
