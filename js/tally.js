// Tally's posts for the character's Discord thread (Halcyon Society register).
// Posted by the Apps Script result page after "update sheet" / "create sheet" (see sheetForms in ui.js):
// the level-up record (new levels, HP, choices, new features) and the shop record in one post.
import * as R from './rules.js';
import { shopState, shopSummary } from './shop.js';
import { computeEquipment } from './equip.js';
import { choicesAt, lineOf } from './featurechoices.js';
import { masteryWeapons } from './rules.js';

export const THREAD_RE = /discord(app)?\.com\/channels\/\d+\/\d+/;
const MAX = 1900; // Discord limit is 2000

// what the character looked like when it was opened for level-up (taken in ui.js when the sheet is opened)
export function baselineOf(st) {
  return { prepared: JSON.parse(JSON.stringify(st.prepared || {})), wildShape: [...(st.wildShape || [])], levels: st.levels.length };
}

const featName = (f) => (f ? f.name + (f.variant ? ` (${f.variant})` : '') : '');
const skip = /^(Ability Score Improvement|Epic Boon|.* Subclass|Subclass Feature|.* feature)$/i;

// Lines about the levels added since the sheet was opened (st.lockedLevels)
export function levelupSummary(db, st, d) {
  const from = st.lockedLevels || 0;
  const rows = d.levelRows.filter((r) => r.index >= from);
  if (!rows.length) return '';
  const who = st.name || 'สมาชิก';
  const hpBefore = d.hp.rows.slice(0, from).reduce((a, r) => a + r.val, 0);
  const clsText = (upTo) => Object.entries(d.levelRows.filter((r) => r.index < upTo).reduce((m, r) => ({ ...m, [r.clsName]: r.classLevel }), {})).map(([c, l]) => `${c} ${l}`).join(' / ');
  const L = ['📜 **บันทึกสมาชิก · The Halcyon Society**',
    `คุณ **${who}** ได้เลื่อนขั้นเป็น **Level ${d.level}** (${from ? clsText(from) + ' → ' : ''}${clsText(d.levelRows.length)})`,
    `HP สูงสุด: ${from ? hpBefore + ' → ' : ''}**${d.hp.total}**`];
  for (const row of rows) {
    const lv = row.lv; const hp = d.hp.rows[row.index];
    const sc = lv.subclass ? R.getSubclass(db, row.clsName, lv.subclass) : d.subclasses[row.clsName];
    L.push('', `**Level ${row.charLevel} · ${row.clsName} ${row.classLevel}** (HP +${hp?.val ?? '?'})`);
    // subclass features: the intro entry (named like the subclass) holds the real ones (named entries or refSubclassFeature)
    const subNames = R.subclassFeaturesAt(db, sc, row.classLevel).flatMap((f) => {
      const refs = (f.data?.entries || []).map((e) => (e?.type === 'refSubclassFeature' ? String(e.subclassFeature).split('|')[0] : e?.type === 'entries' && e.name ? e.name : null)).filter(Boolean);
      return refs.length ? refs : [f.ref.split('|')[0]];
    });
    const feats = [...R.classFeaturesAt(db, row.cls, row.classLevel).map((f) => f.ref.split('|')[0]), ...subNames]
      .filter((n) => !skip.test(n) && n !== sc?.name);
    if (feats.length) L.push(`• Feature ใหม่: ${[...new Set(feats)].join(', ')}`);
    const picks = [];
    if (lv.subclass) picks.push(`Subclass: ${sc?._camp?.display || sc?.name || lv.subclass}`);
    if (lv.order) picks.push(lv.order);
    if (lv.asi?.mode === 'feat' && lv.asi.feat) picks.push(`Feat: ${featName(lv.asi.feat)}`);
    else if (lv.asi?.ab && Object.keys(lv.asi.ab).length) picks.push(`ASI: ${Object.entries(lv.asi.ab).map(([a, n]) => `${R.ABIL_SHORT[a] || a} +${n}`).join(', ')}`);
    if (lv.fightingStyle) picks.push(`Fighting Style: ${lv.fightingStyle.name}`);
    for (const [name, list] of Object.entries(lv.options || {})) if (list?.length) picks.push(`${name}: ${list.map((x) => String(x).replace(/^[^:]+: /, '')).join(', ')}`);
    for (const def of choicesAt(row, sc)) { const v = (lv.fc?.[def.id] || []).filter(Boolean); if (v.length) picks.push(v.map((x) => lineOf(def, x)).join(', ')); }
    if (lv.mastery?.length) picks.push(`Weapon Mastery: ${lv.mastery.map((n) => `${n} (${masteryWeapons(db).find((w) => w.name === n)?.mastery || '?'})`).join(', ')}`);
    const sk = [...(lv.skills || []), ...(lv.bonusSkills || []), ...(lv.subSkills || [])];
    if (sk.length) picks.push(`Skill: ${sk.join(', ')}`);
    const ex = [...(lv.expertise || []), ...(lv.subExpertise || [])];
    if (ex.length) picks.push(`Expertise: ${ex.join(', ')}`);
    if (lv.spells?.cantrips?.length) picks.push(`Cantrip: ${lv.spells.cantrips.join(', ')}`);
    if (lv.spells?.book?.length) picks.push(`ลงตำราเวท: ${lv.spells.book.join(', ')}`);
    for (const p of picks) L.push(`• ${p}`);
  }
  // spells prepared and Wild Shape forms that changed since the sheet was opened
  const base = st.baseline || {};
  for (const c of d.spellcasting) {
    const before = new Set(base.prepared?.[c.cls] || []);
    const now = c.chosen.prepared || [];
    const add = now.filter((n) => !before.has(n)); const drop = [...before].filter((n) => !now.includes(n));
    if (add.length || drop.length) L.push('', `**Spell ของ ${c.cls}**${add.length ? `\n• เพิ่ม: ${add.join(', ')}` : ''}${drop.length ? `\n• เอาออก: ${drop.join(', ')}` : ''}`);
  }
  const wsNow = st.wildShape || []; const wsBefore = new Set(base.wildShape || []);
  const wsAdd = wsNow.filter((n) => !wsBefore.has(n));
  if (wsAdd.length) L.push('', `**Wild Shape** รูปร่างใหม่: ${wsAdd.join(', ')}`);
  return L.join('\n');
}

// The whole post: level-up record and shop record. '' when there is nothing to report.
export function threadPost(db, st, d) {
  const parts = [];
  if (st.mode === 'levelup') { const t = levelupSummary(db, st, d); if (t) parts.push(t); }
  if (st.shop?.log?.length) parts.push(shopSummary(st, shopState(db, st, computeEquipment(db, st, d))));
  if (!parts.length) return '';
  let text = parts.join('\n\n');
  if (!st.shop?.log?.length) text += '\n\n_Tally บันทึกลงทะเบียนสมาชิกเรียบร้อยแล้ว ขอให้โชคดีในภารกิจครั้งหน้า_';
  if (text.length > MAX) text = text.slice(0, MAX - 40).replace(/\n[^\n]*$/, '') + '\n… (ยาวเกิน ดูรายละเอียดใน Sheet)';
  return text;
}
