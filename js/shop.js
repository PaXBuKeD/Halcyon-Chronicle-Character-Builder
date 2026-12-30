// Shop (กฎ R04): what is for sale, prices, buying and selling, and the item notes written into the sheet.
// - Player's Handbook (2024) weapons, armor, tools and gear at book price; guns from the "ปืนที่มีขายใน Novia" table
// - Potions by rarity (R04 table: Common 50, Uncommon 200, Rare 2,000, Very Rare 20,000 GP)
// - Spell Scrolls Cantrip–Level 5 (R04 table) + the cost of a Material component that has a price; spells from C04
// - Trade Bars and Trade Goods at Dungeon Master's Guide (2024) price
// - Spellcasting Services (money only)
// Selling: ordinary equipment in good condition at half price. Permanent magic items are never bought or sold here.
import { findItem, money } from './equip.js';
import { entriesToText, tagsToText } from './render.js';
import { norm } from './data.js';

const GP = 100;
export const POTION_PRICE = { common: 50 * GP, uncommon: 200 * GP, rare: 2000 * GP, 'very rare': 20000 * GP };
export const SCROLL_PRICE = [30, 50, 200, 300, 2000, 3000].map((g) => g * GP);
export const NOVIA_GUNS = [
  { name: 'Pistol', source: 'XPHB', telluria: 'ปืนพกนกสับ (Flintlock Pistol)' },
  { name: 'Musket', source: 'XPHB', telluria: 'ปืนคาบศิลา (Long Musket)' },
  { name: 'Revolver', source: 'XDMG', cp: 300 * GP, telluria: 'ปืนลูกโม่ (Frontier Revolver)' },
  { name: 'Hunting Rifle', source: 'XDMG', cp: 500 * GP, telluria: 'ไรเฟิลล่าสัตว์ (Hunting Rifle)' },
  { name: 'Shotgun', source: 'XDMG', cp: 400 * GP, telluria: 'ปืนลูกซอง (Coach Shotgun)' },
];
export const SERVICES = [
  ['Cure Wounds', 10], ['Identify', 20], ['Lesser Restoration', 40], ['Prayer of Healing', 40], ['Dispel Magic', 90],
  ['Remove Curse', 90], ['Speak with Dead', 90], ['Divination', 210], ['Greater Restoration', 450], ['Raise Dead', 1000],
  ['Resurrection', 3000], ['True Resurrection', 30000],
].map(([n, g]) => ({ name: n, cp: g * GP }));

const TYPE_LABEL = {
  M: 'Melee Weapon', R: 'Ranged Weapon', A: 'Ammunition', LA: 'Light Armor', MA: 'Medium Armor', HA: 'Heavy Armor', S: 'Shield',
  AT: "Tool (Artisan's Tools)", T: 'Tool', INS: 'Tool (Musical Instrument)', GS: 'Tool (Gaming Set)', G: 'Adventuring Gear',
  SCF: 'Spellcasting Focus', FD: 'Food and Drink', P: 'Potion', SC: 'Scroll', TG: 'Trade Good', TB: 'Trade Bar', TAH: 'Tack and Harness', MNT: 'Mount',
};
const CAT = { M: 'อาวุธ', R: 'อาวุธ', A: 'กระสุน', LA: 'เกราะ', MA: 'เกราะ', HA: 'เกราะ', S: 'เกราะ', AT: 'Tool', T: 'Tool', INS: 'Tool', GS: 'Tool', G: 'อุปกรณ์', SCF: 'อุปกรณ์', FD: 'อุปกรณ์' };
const PROP = { '2H': 'Two-Handed', A: 'Ammunition', AF: 'Ammunition (Firearm)', BF: 'Burst Fire', F: 'Finesse', H: 'Heavy', L: 'Light', LD: 'Loading', R: 'Reach', RLD: 'Reload', T: 'Thrown', V: 'Versatile' };
const DMG = { A: 'Acid', B: 'Bludgeoning', C: 'Cold', F: 'Fire', O: 'Force', L: 'Lightning', N: 'Necrotic', P: 'Piercing', I: 'Poison', Y: 'Psychic', R: 'Radiant', S: 'Slashing', T: 'Thunder' };
const typeOf = (it) => String(it?.type || '').split('|')[0];

// what a line of the log comes to: whole copper only (a Sling Bullet is 1/5 CP), rounded up when buying and down when selling
export const lineCp = (e) => { const n = e.cp * e.qty; return e.act === 'sell' ? Math.floor(n + 1e-6) : Math.ceil(n - 1e-6); };
export const priceText = (cp) => money(cp).text;
// "5 GP, 3 lb." line of a note
const costLine = (cp, w) => [cp != null ? priceText(cp) : '', w ? `${w} lb.` : ''].filter(Boolean).join(', ');

// ---------- catalog ----------
let cache = null;
export function catalog(db) {
  if (cache?.db === db) return cache.list;
  const list = [];
  const add = (o) => list.push({ sellable: false, ...o, id: `${o.cat}|${o.name}` });
  // Player's Handbook (2024) equipment
  for (const it of db.items) {
    if (it.source !== 'XPHB' || it.value == null || (it.rarity && it.rarity !== 'none')) continue;
    const t = typeOf(it); if (!CAT[t] || it.firearm) continue;
    add({ cat: CAT[t], name: it.name, src: it.source, cp: it.value, item: it, sellable: true });
  }
  for (const g of NOVIA_GUNS) {
    const it = findItem(db, `${g.name}|${g.source}`);
    if (it) add({ cat: 'ปืน (Novia)', name: it.name, src: it.source, cp: g.cp ?? it.value, item: it, sellable: true, sub: g.telluria });
  }
  // potions (consumable magic items, Dungeon Master's Guide 2024 / allowed books)
  for (const it of db.items) {
    if (typeOf(it) !== 'P' || !POTION_PRICE[it.rarity] || !['XDMG', 'TCE', 'FTD'].includes(it.source)) continue;
    if (list.some((x) => x.cat === 'Potion' && x.name === it.name)) continue;
    add({ cat: 'Potion', name: it.name, src: it.source, cp: POTION_PRICE[it.rarity], item: it, sub: it.rarity[0].toUpperCase() + it.rarity.slice(1) });
  }
  // trade goods and bars (Dungeon Master's Guide 2024)
  for (const it of db.items) if (it.source === 'XDMG' && ['TG', 'TB'].includes(typeOf(it)) && it.value != null) add({ cat: 'Trade Good / Bar', name: it.name, src: it.source, cp: it.value, item: it, sellable: true });
  // spell scrolls Cantrip–5 (C04 list); a priced Material component is added on top
  for (const s of db.spells || []) {
    if (s.level > 5) continue;
    const mat = s.components?.m?.cost || 0;
    add({ cat: 'Spell Scroll', name: `Spell Scroll (${s.name})`, spell: s, cp: SCROLL_PRICE[s.level] + mat, sub: `${s.level ? 'Level ' + s.level : 'Cantrip'}${mat ? ` · รวมค่า Material ${priceText(mat)}` : ''}` });
  }
  for (const sv of SERVICES) add({ cat: 'Spellcasting Service', name: sv.name, cp: sv.cp, service: true, sub: 'บริการ ไม่เพิ่มของในกระเป๋า' });
  cache = { db, list };
  return list;
}
// Crafter (Player's Handbook 2024): 20 percent off every nonmagical item the character buys. Potions, scrolls, magic items and services stay at full price,
// and so do trade goods, trade bars, gems and art, because the shop buys those back at full price (R04)
const byName = (db, name) => [...db.itemsByName?.get(norm(name)) || []].sort((a, b) => (ORDER.indexOf(a.source) + 1 || 99) - (ORDER.indexOf(b.source) + 1 || 99));
const tradeGood = (it) => !!it && (!it.rarity || it.rarity === 'none') && /^(TG|TB|\$G|\$A)$/.test(typeOf(it));
const magical = (db, e) => /^(Potion|Spell Scroll)\|/.test(e.id || '') || /\+\d|^\s*(potion|spell scroll)\b/i.test(e.name) || (([a]) => !!a?.rarity && a.rarity !== 'none')(byName(db, e.name)); // "Bolt" is ammunition first, a magic item of another book second
export const crafterPrice = (db, e, on) => { const full = e.full ?? e.cp; return on && !e.service && !magical(db, e) && !tradeGood(byName(db, e.name)[0]) ? (full < 1 ? full * 0.8 : Math.max(1, Math.round(full * 0.8))) : full; };
// the log keeps the full price in `full`, so gaining or losing the feat changes the price paid
export function repriceLog(db, log, on) {
  for (const e of log || []) {
    if (e.act === 'sell' && tradeGood((e.src && findItem(db, `${e.name}|${e.src}`)) || best(db, e.name))) { e.cp = sellPrice(db, e.name, e.src); e.sub = 'เต็มราคา'; } // drafts from before 30 Dec 2026 hold half
    if (e.act !== 'buy') continue; const full = e.full ?? e.cp, cp = crafterPrice(db, e, on); e.cp = cp; if (cp !== full) e.full = full; else delete e.full;
  }
}
export const catalogEntry = (db, id) => catalog(db).find((x) => x.id === id);

// ---------- what the character owns: base (starting gear or the sheet) + shop log ----------
// base: { items: [{name, qty, src?, cost?, weight?}], cp }
export function baseInventory(db, st, equip) {
  const inv = st.mode === 'levelup' ? st.sheetCells?.Inventory : null;
  if (inv) {
    const items = [];
    for (let r = 3; r <= 76; r++) if (inv[`J${r}`]) items.push({ name: String(inv[`J${r}`]), qty: +inv[`I${r}`] || 1, cost: inv[`R${r}`], weight: inv[`U${r}`], fromSheet: true, row: r });
    const cp = (+inv.D3 || 0) + (+inv.D6 || 0) * 10 + (+inv.D12 || 0) * GP;
    return { items, cp, fromSheet: true };
  }
  return { items: equip.items.map((x) => ({ ...x })), cp: equip.cp, fromSheet: false };
}
// something the shop does not list (R04 covers the ordinary goods): the player types its name and price, e.g. "Diamond" 300 GP for a spell's Material component
const nameKey = (n) => norm(n) || String(n).toLowerCase().trim(); // norm() keeps a-z and 0-9 only
export function customGood(name, cp, w = 0) {
  const n = String(name ?? '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, ' ').replace(/[*_~`|\\<>[\]#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60).replace(/^[\s=+@'\-−]+/, '');
  const lb = Math.round((Number(w) || 0) * 100) / 100;
  if (!/[\p{L}\p{N}]/u.test(n) || !Number.isInteger(cp) || cp < 1 || cp > 1e8 || lb < 0 || lb > 9999) return null;
  return { id: `custom|${n}|${cp}|${lb}`, name: n, cp, w: lb, custom: true };
}
// the book price of that name, when the shop sells it (typing a lower one is not allowed)
export function listedPrice(db, name) {
  const k = norm(name); if (!k) return 0;
  const it = best(db, name), book = it && (!it.rarity || it.rarity === 'none') && !String(it.type || '').startsWith('$') ? it.value || 0 : 0;
  return Math.max(book, ...catalog(db).filter((x) => !x.service && norm(x.name) === k).map((x) => x.cp));
}
export function shopState(db, st, equip) {
  const base = baseInventory(db, st, equip);
  const items = base.items.map((x) => ({ ...x }));
  let cp = base.cp;
  const find = (n) => items.find((x) => !x.custom && nameKey(x.name) === nameKey(n));
  for (const g of equip?.granted || []) if (!find(g.name)) items.push({ name: g.name, qty: 1, granted: true, from: g.from });
  for (const e of st.shop?.log || []) {
    if (e.act === 'buy') {
      cp -= lineCp(e);
      if (e.service) continue;
      if (e.custom) { items.push({ name: e.name, qty: e.qty, custom: true, cp: e.full ?? e.cp, w: e.w, bought: true }); continue; }
      const have = find(e.name);
      if (have) have.qty += e.qty; else items.push({ name: e.name, qty: e.qty, src: e.src, bought: true });
    } else if (e.act === 'sell') {
      cp += lineCp(e);
      const have = find(e.name);
      if (have) have.qty -= e.qty;
    }
  }
  // sheet rows sold out are kept (qty 0) so their row on the sheet can be emptied
  return { items: items.filter((x) => x.qty > 0), soldOut: items.filter((x) => x.qty <= 0 && x.fromSheet), cp, base, money: money(Math.max(0, cp)), short: cp < 0 };
}
// what the shop pays for an item the character owns: half for ordinary equipment, the full price for trade goods, trade bars, gems and art (R04)
// same name in several books: the 2024 books first
const ORDER = ['XPHB', 'XDMG', 'TCE', 'FTD'];
function best(db, name) {
  return byName(db, name)[0] || findItem(db, name);
}
// price the sheet's Cost cell holds, in cp: plain number = gp, or "5,000 gp" / "5 sp" / "1 cp"
export function costCp(cost) {
  const m = String(cost ?? '').replace(/,/g, '').trim().match(/^(\d+(?:\.\d+)?)\s*(gp|sp|cp|pp)?\.?$/i);
  if (!m) return null;
  const cp = Math.round(+m[1] * { pp: 1000, gp: 100, sp: 10, cp: 1 }[(m[2] || 'gp').toLowerCase()]);
  return cp > 0 ? cp : null;
}
// cost: the sheet's Cost cell, used for things the player added that are not in the books (half of it)
export const sellsFull = (db, name, src) => tradeGood((src && findItem(db, `${name}|${src}`)) || best(db, name));
export function sellPrice(db, name, src, cost) {
  const it = (src && findItem(db, `${name}|${src}`)) || best(db, name);
  if (!it) { const cp = costCp(cost); return cp ? Math.floor(cp / 2) : null; }
  if (it.value == null || (it.rarity && it.rarity !== 'none')) return null;
  return tradeGood(it) ? it.value : Math.floor(it.value / 2);
}

// text for the thread post (R04: what was bought or sold, the price and the money left), told by Tally,
// the construct at the Halcyon Society counter who posts it through the webhook
export function shopSummary(st, state) {
  const log = st.shop?.log || [];
  if (!log.length) return '';
  const who = st.name || 'สมาชิก';
  const buy = log.some((e) => e.act === 'buy' && !e.service), sell = log.some((e) => e.act === 'sell'), svc = log.some((e) => e.service);
  const did = [buy && sell ? 'ซื้อขายของ' : buy ? 'ซื้อของ' : sell ? 'ขายของ' : '', svc ? 'ใช้บริการร่าย Spell' : ''].filter(Boolean).join(' และ');
  const L = ['⚙️ **บันทึกการค้า · The Halcyon Society**', `คุณ **${who}** ได้ทำการ${did} ตามรายการนี้`];
  for (const e of log) L.push(`• ${e.service ? 'จ้าง' : e.act === 'buy' ? 'ซื้อ' : 'ขาย'} ${e.name}${e.qty > 1 ? ` ×${e.qty}` : ''} · ${e.act === 'buy' ? '−' : '+'}${priceText(lineCp(e))}${e.custom ? ` (พิมพ์เอง${e.qty > 1 ? ` ชิ้นละ ${priceText(e.cp)}` : ''})` : ''}${e.full ? ' (ลด 20% จาก Crafter)' : ''}`);
  L.push(`ยอดเงินคงเหลือ: **${state.money.text}**`);
  return L.join('\n');
}

// ---------- notes on item cells (no links) ----------
export function itemNote(db, name, src) {
  if (/^Spell Scroll \((.+)\)$/.test(name)) {
    const sp = db.spellByName?.get(norm(name.match(/^Spell Scroll \((.+)\)$/)[1]));
    return sp ? `Scroll · ${sp.level ? 'Level ' + sp.level : 'Cantrip'} spell\n\n${sp.name}\n\n${entriesToText(sp.entries)}` : null;
  }
  const it = (src && findItem(db, `${name}|${src}`)) || best(db, name);
  if (!it) return null;
  const t = typeOf(it);
  const gun = NOVIA_GUNS.find((g) => g.name === it.name && g.source === it.source);
  const L = [];
  const kind = [TYPE_LABEL[t] || (it.wondrous ? 'Wondrous Item' : ''), it.rarity && it.rarity !== 'none' ? it.rarity[0].toUpperCase() + it.rarity.slice(1) : ''].filter(Boolean).join(', ');
  const head = [kind, costLine(gun?.cp ?? it.value, it.weight)].filter(Boolean).join('\n');
  if (head) L.push(head);
  if (it.weapon || it.dmg1) {
    const props = (it.property || []).map((p) => { if (p?.uid) { const c = p.uid.split('|')[0]; return `${PROP[c] || c}${p.note ? ` (${p.note})` : ''}`; } const k = String(p).split('|')[0]; return k === 'V' && it.dmg2 ? `Versatile (${it.dmg2})` : k === 'T' || k === 'A' ? `${PROP[k]}${it.range ? ` (Range ${it.range})` : ''}` : PROP[k] || k; });
    L.push(`${it.weaponCategory ? it.weaponCategory[0].toUpperCase() + it.weaponCategory.slice(1) + ' ' : ''}Weapon · ${it.dmg1 || ''} ${DMG[it.dmgType] || ''}`.trim());
    if (props.length) L.push(`Properties: ${props.join(', ')}${it.range && !(it.property || []).some((p) => /^[TA]\|/.test(String(p)) || /^[TA]$/.test(String(p))) ? ` · Range ${it.range}` : ''}${it.reload ? ` · Reload ${it.reload}` : ''}`);
    if (it.mastery?.length) {
      const m = String(it.mastery[0]?.uid || it.mastery[0]).split('|')[0];
      const md = (db.raw.itemMastery || []).find((x) => x.name === m && x.source === 'XPHB');
      L.push(`Mastery: ${m}${md ? '. ' + entriesToText(md.entries) : ''}`);
    }
  }
  if (it.armor || ['LA', 'MA', 'HA', 'S'].includes(t)) {
    const ac = t === 'S' ? `+${it.ac || 2}` : t === 'LA' ? `${it.ac} + Dex modifier` : t === 'MA' ? `${it.ac} + Dex modifier (max 2)` : `${it.ac}`;
    L.push(`AC ${ac}${it.strength ? ` · Strength ${it.strength}` : ''}${it.stealth ? ' · Stealth: Disadvantage' : ''}`);
  }
  if (it.entries?.length) L.push(entriesToText(it.entries));
  if (it.packContents?.length) { /* the entries already list the contents */ }
  const te = (db.raw.itemType || []).find((x) => x.abbreviation === t && x.source === 'XPHB');
  if (te?.entries && ['T', 'AT', 'INS', 'GS'].includes(t)) L.push(entriesToText(te.entries));
  return L.join('\n\n').replace(/\n{3,}/g, '\n\n').trim() || null;
}
export const _tags = tagsToText;
