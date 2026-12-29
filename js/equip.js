// Starting equipment from class and background (5eTools startingEquipment data)
import { norm, key } from './data.js';
import { START5, magicItemOf } from './magicitems.js';

const TYPE_LABEL = {
  weaponSimple: 'Simple Weapon', weaponMartial: 'Martial Weapon', weaponSimpleMelee: 'Simple Melee Weapon',
  weaponMartialMelee: 'Martial Melee Weapon', weaponSimpleRanged: 'Simple Ranged Weapon', weaponMartialRanged: 'Martial Ranged Weapon',
  instrumentMusical: 'Musical Instrument', toolArtisan: "Artisan's Tools", setGaming: 'Gaming Set',
  focusSpellcastingArcane: 'Arcane Focus', focusSpellcastingDruidic: 'Druidic Focus', focusSpellcastingHoly: 'Holy Symbol',
};
const typeOf = (it) => String(it.type || '').split('|')[0];

export function itemsOfType(db, t) {
  if (String(t).includes('|')) return [...new Set(t.split('|').flatMap((x) => itemsOfType(db, x)))]; // the player picks from several kinds (Monk: a tool or an instrument)
  const base = db.items.filter((i) => ['XPHB'].includes(i.source));
  switch (t) {
    case 'weaponSimple': return base.filter((i) => i.weaponCategory === 'simple');
    case 'weaponMartial': return base.filter((i) => i.weaponCategory === 'martial');
    case 'weaponSimpleMelee': return base.filter((i) => i.weaponCategory === 'simple' && typeOf(i) === 'M');
    case 'weaponMartialMelee': return base.filter((i) => i.weaponCategory === 'martial' && typeOf(i) === 'M');
    case 'weaponSimpleRanged': return base.filter((i) => i.weaponCategory === 'simple' && typeOf(i) === 'R');
    case 'weaponMartialRanged': return base.filter((i) => i.weaponCategory === 'martial' && typeOf(i) === 'R');
    case 'instrumentMusical': return base.filter((i) => typeOf(i) === 'INS');
    case 'toolArtisan': return base.filter((i) => typeOf(i) === 'AT');
    case 'setGaming': return base.filter((i) => typeOf(i) === 'GS');
    case 'focusSpellcastingArcane': return base.filter((i) => i.arcana || (typeOf(i) === 'SCF' && i.scfType === 'arcane'));
    case 'focusSpellcastingDruidic': return base.filter((i) => typeOf(i) === 'SCF' && i.scfType === 'druid');
    case 'focusSpellcastingHoly': return base.filter((i) => typeOf(i) === 'SCF' && i.scfType === 'holy');
    default: return [];
  }
}

export function findItem(db, ref) {
  let [name, src] = String(ref).split('|');
  if (norm(name) === 'bullet' && norm(src) === 'valdagunslinger') { name = 'Firearm Bullet'; src = 'XPHB'; } // R04: every gun uses Firearm Bullets
  // a 2024 version always wins over the same item in another book (Bag of Holding, Revolver of the Gunslinger class...)
  const first = (db.itemsByName.get(norm(name)) || [])[0];
  if (first && ['XPHB', 'XDMG'].includes(first.source) && !['XPHB', 'XDMG'].includes(String(src || '').toUpperCase())) return first;
  return db.itemByKey.get(key(name, src || 'xphb')) || first;
}

// Returns {options:{A:[...],B:[...]}} where each line is {kind:'item'|'gold'|'special'|'type', ...}
export function equipmentOptions(db, startingEquipment) {
  const data = Array.isArray(startingEquipment) ? startingEquipment : startingEquipment?.defaultData;
  if (!data?.length) return null;
  const opts = {};
  for (const block of data) {
    for (const [k, list] of Object.entries(block)) {
      const K = k.toUpperCase();
      if (K === '_') continue;
      opts[K] = (opts[K] || []).concat(list.map((e) => parseLine(db, e)));
    }
  }
  return opts;
}
const caps = (n) => (/[A-Z]/.test(n) ? n : n.replace(/(^|[\s-])[a-z]/g, (x) => x.toUpperCase())); // "holy symbol" → "Holy Symbol"
function parseLine(db, e) {
  if (typeof e === 'string') { const it = findItem(db, e); return { kind: 'item', name: it?.name || e.split('|')[0], item: it, qty: 1 }; }
  if (e.value !== undefined) return { kind: 'gold', cp: e.value };
  if (e.special) return { kind: 'special', name: e.special, qty: e.quantity || 1 };
  if (e.equipmentType) return { kind: 'type', type: e.equipmentType, label: e.displayName || TYPE_LABEL[e.equipmentType] || e.equipmentType, qty: e.quantity || 1 };
  if (e.equipmentTypes?.length) return { kind: 'type', type: e.equipmentTypes.join('|'), label: e.displayName || e.equipmentTypes.map((x) => TYPE_LABEL[x] || x).join(' หรือ '), qty: e.quantity || 1 };
  if (e.item) { const it = findItem(db, e.item); return { kind: 'item', name: e.displayName || it?.name || caps(e.item.split('|')[0]), baseName: it?.name, item: it, qty: e.quantity || 1 }; }
  return { kind: 'special', name: JSON.stringify(e) };
}

export function money(cp) {
  const gp = Math.floor(cp / 100); const sp = Math.floor((cp % 100) / 10); const c = cp % 10;
  return { gp, sp, cp: c, text: [gp && `${gp} GP`, sp && `${sp} SP`, c && `${c} CP`].filter(Boolean).join(' ') || '0 GP' };
}

// Items not from Player's Handbook (2024) / Dungeon Master's Guide (2024): C05 asks the DM to check (may get 50 GP instead)
export function nonCoreItems(lines) {
  return lines.filter((l) => l.kind === 'item' && l.item && !['XPHB', 'XDMG'].includes(l.item.source));
}

// What the class and background give (choice A/B, picked items), money, and the Level 5 magic item
export function computeEquipment(db, st, d) {
  const first = d.levelRows[0]?.cls;
  const items = []; let cp = 0; const notes = [];
  const take = (opts, choice, prefix) => {
    if (!opts) return [];
    const lines = opts[choice] || [];
    lines.forEach((l, j) => {
      if (l.kind === 'gold') cp += l.cp;
      else if (l.kind === 'item') items.push({ name: l.baseName && l.name !== l.baseName && !/\(/.test(l.name) ? l.baseName : l.name, qty: l.qty, src: l.item?.source });
      else if (l.kind === 'type') { const pick = st.equipment.picks[`${prefix}${j}`]; if (pick) items.push({ name: pick, qty: l.qty }); else notes.push(`ยังไม่ได้เลือก ${l.label}`); }
      else if (l.kind === 'special') items.push({ name: l.name, qty: l.qty || 1 });
    });
    return lines;
  };
  const cOpts = first ? equipmentOptions(db, first.startingEquipment) : null;
  const bOpts = d.bg ? equipmentOptions(db, d.bg.startingEquipment) : null;
  take(cOpts, st.equipment.classOpt || 'A', 'c');
  const bgLines = take(bOpts, st.background.equip || 'A', 'b');
  // Level 5: magic item (R01), and 500 GP for a character that starts at Level 5
  const mi = d.level >= 5 ? magicItemOf(st) : null;
  if (mi && (!mi.weapon || st.magicItem?.weapon)) items.push({ name: mi.display, qty: 1, magic: true });
  if (d.level >= 5 && st.start5) cp += START5.gp * 100;
  // things a subclass hands over (Alchemist's Supplies, Herbalism Kit...): added to the inventory with the shop
  return { items, cp, money: money(cp), notes, cOpts, bOpts, nonCore: nonCoreItems(bgLines), magic: mi, granted: d.grantedItems || [] };
}
