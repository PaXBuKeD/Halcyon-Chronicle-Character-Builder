// Druid Wild Shape known forms (Player's Handbook 2024): Beasts from the Monster Manual (2025) only.
// Druid 2: 4 forms CR 1/4, no Fly Speed · Druid 4: 6 forms CR 1/2 · Druid 8: 8 forms CR 1, Fly Speed allowed.
// Swarms are not Beast forms. Circle of the Moon: max CR = Druid level ÷ 3 (round down) when that is higher.
import { entriesToText, tagsToText } from './render.js';

export const crNum = (cr) => {
  const c = typeof cr === 'object' && cr ? cr.cr : cr;
  if (c == null) return 99;
  return String(c).includes('/') ? String(c).split('/').reduce((a, b) => +a / +b) : +c;
};
export const crText = (n) => ({ 0.125: '1/8', 0.25: '1/4', 0.5: '1/2' }[n] || String(n));

export function isBeastForm(m) {
  const t = typeof m.type === 'object' ? m.type : { type: m.type };
  return m.source === 'XMM' && t.type === 'beast' && !t.swarmSize;
}

export function wildShapeRules(db, d) {
  const lvl = d.levelRows.filter((r) => r.clsName === 'Druid').length;
  if (lvl < 2) return null;
  const tier = lvl >= 8 ? { count: 8, cr: 1, fly: true } : lvl >= 4 ? { count: 6, cr: 0.5, fly: false } : { count: 4, cr: 0.25, fly: false };
  const sc = d.subclasses?.Druid;
  const moon = !!sc && /moon/i.test(`${sc._camp?.shortName || ''} ${sc.shortName || ''} ${sc.name || ''}`);
  const maxCR = moon ? Math.max(tier.cr, Math.floor(lvl / 3)) : tier.cr;
  return { druidLevel: lvl, count: tier.count, maxCR, fly: tier.fly, moon };
}

export function formProblem(m, rules) {
  if (!m) return 'ไม่พบในข้อมูล';
  if (crNum(m.cr) > rules.maxCR) return `CR ${crText(crNum(m.cr))} เกิน ${crText(rules.maxCR)}`;
  if (!rules.fly && m.speed?.fly) return 'มี Fly Speed (ได้ตั้งแต่ Druid 8)';
  return '';
}

const SIZE = { T: 'Tiny', S: 'Small', M: 'Medium', L: 'Large', H: 'Huge', G: 'Gargantuan' };
const mod = (n) => { const v = Math.floor((n - 10) / 2); return v >= 0 ? `+${v}` : String(v); };
const speedText = (sp) => Object.entries(sp || {}).filter(([k]) => k !== 'canHover').map(([k, v]) => `${k === 'walk' ? '' : k[0].toUpperCase() + k.slice(1) + ' '}${typeof v === 'object' ? v.number : v} ft.`).join(', ');

// plain text for the sheet note and the picker
export function beastText(m) {
  const L = [];
  L.push(`Beast form · ${(m.size || []).map((s) => SIZE[s] || s).join('/')} Beast · CR ${crText(crNum(m.cr))}`);
  L.push(`AC ${[].concat(m.ac || []).map((a) => (typeof a === 'object' ? a.ac : a))[0]} · HP ${m.hp?.average ?? ''}${m.hp?.formula ? ` (${m.hp.formula})` : ''} · Speed ${speedText(m.speed)}`);
  L.push(['str', 'dex', 'con', 'int', 'wis', 'cha'].map((a) => `${a.toUpperCase()} ${m[a]} (${mod(m[a])})`).join('  '));
  const extra = [];
  if (m.skill) extra.push('Skills ' + Object.entries(m.skill).map(([k, v]) => `${k[0].toUpperCase() + k.slice(1)} ${v}`).join(', '));
  if (m.senses?.length) extra.push('Senses ' + m.senses.map(tagsToText).join(', ') + (m.passive != null ? `, Passive Perception ${m.passive}` : ''));
  if (extra.length) L.push(extra.join(' · '));
  for (const [k, head] of [['trait', ''], ['action', 'Actions'], ['bonus', 'Bonus Actions'], ['reaction', 'Reactions']]) {
    if (!m[k]?.length) continue;
    if (head) L.push(head);
    L.push(entriesToText(m[k]));
  }
  return L.join('\n\n');
}
