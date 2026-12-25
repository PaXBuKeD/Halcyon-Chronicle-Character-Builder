// Magic Item for Level 5 (rule R01 "เริ่มที่ Level 5"): pick 1 from this list.
// A character that starts at Level 1 also gets one when it reaches Level 5.
// gear = row name in the sheet's Gear Info (goes to Equipped Items), attack = row name in Attack Info,
// data = item name in the rules data (for the note on the sheet).
export const LEVEL5_ITEMS = [
  { name: 'All-Purpose Tool, +1', suits: 'Artificer', gear: 'All-Purpose Tool +1', data: '+1 All-Purpose Tool' },
  { name: 'Amulet of the Devout, +1', suits: 'Cleric, Paladin', gear: 'Amulet of the Devout +1', data: '+1 Amulet of the Devout' },
  { name: 'Arcane Grimoire, +1', suits: 'Wizard', gear: 'Arcane Grimoire +1', data: '+1 Arcane Grimoire' },
  { name: 'Bag of Holding', suits: 'ทุก Class', gear: 'Bag of Holding', data: 'Bag of Holding' },
  { name: 'Bloodwell Vial, +1', suits: 'Sorcerer', gear: 'Bloodwell Vial +1', data: '+1 Bloodwell Vial' },
  { name: 'Dragonhide Belt, +1', suits: 'Monk', gear: 'Dragonhide Belt +1', data: '+1 Dragonhide Belt' },
  { name: 'Moon Sickle, +1', suits: 'Druid, Ranger', gear: 'Moon Sickle +1', attack: 'Moon Sickle +1', data: '+1 Moon Sickle' },
  { name: "Rhythm-Maker's Drum, +1", suits: 'Bard', gear: "Rhythm-Maker's Drum +1", data: "+1 Rhythm-Maker's Drum" },
  { name: 'Rod of the Pact Keeper, +1', suits: 'Warlock', gear: 'Rod of the Pact Keeper +1', data: '+1 Rod of the Pact Keeper' },
  { name: 'Shield, +1', suits: 'ผู้ที่ใช้โล่เป็น', gear: 'Shield +1', replaces: 'Shield' },
  { name: 'Wand of the War Mage, +1', suits: 'ผู้ใช้ Spell ทุก Class', gear: 'Wand of the War Mage +1', data: '+1 Wand of the War Mage' },
  { name: 'Weapon, +1', suits: 'ผู้ที่ใช้อาวุธ (รวมปืนที่มีขายใน Novia)', weapon: true },
  { name: 'Wraps of Unarmed Power, +1', suits: 'Monk, สายมือเปล่า และ natural weapon', gear: 'Wraps of Unarmed Power +1', attack: 'Unarmed Strike +1', data: '+1 Wraps of Unarmed Power', r08: true },
];

// Weapons that have a "+1" row in the sheet's Attack Info
export const PLUS1_WEAPONS = ['Club', 'Dagger', 'Greatclub', 'Handaxe', 'Javelin', 'Light Hammer', 'Mace', 'Quarterstaff', 'Sickle', 'Spear',
  'Light Crossbow', 'Dart', 'Shortbow', 'Sling', 'Battleaxe', 'Flail', 'Glaive', 'Greataxe', 'Greatsword', 'Halberd', 'Lance', 'Longsword',
  'Maul', 'Morningstar', 'Pike', 'Rapier', 'Scimitar', 'Shortsword', 'Trident', 'War Pick', 'Warhammer', 'Whip', 'Blowgun', 'Hand Crossbow',
  'Heavy Crossbow', 'Longbow', 'Pistol', 'Musket'];
// Guns sold in Novia (rule R04) that have no "+1" row in Attack Info: the plain row goes on the sheet, with a note to add the +1 by hand
export const PLUS1_BY_HAND = ['Revolver', 'Hunting Rifle', 'Shotgun'];
export const PLUS1_CHOICES = [...PLUS1_WEAPONS, ...PLUS1_BY_HAND];

export const START5 = { gp: 500, dt: 40 };

// What the +1 does, for the note on the sheet
export const PLUS1_NOTE = '+1 bonus to attack and damage rolls made with this magic weapon.';
export const BY_HAND_NOTE = 'Sheet ไม่มีแถว +1 ของปืนกระบอกนี้ ตัวเลขในแถวนี้เป็นของปืนธรรมดา ต้องบวก +1 ให้ Attack และ Damage เอง';
export const weaponNote = (mi) => PLUS1_NOTE + (mi.byHand ? `\n\n${BY_HAND_NOTE}` : '');

export function magicItemOf(st) {
  const m = st.magicItem || {};
  const it = LEVEL5_ITEMS.find((x) => x.name === m.name);
  if (!it) return null;
  if (it.weapon) {
    if (!m.weapon) return { ...it, display: 'Weapon, +1' };
    const byHand = PLUS1_BY_HAND.includes(m.weapon);
    return { ...it, display: `${m.weapon}, +1`, attack: byHand ? m.weapon : `${m.weapon} +1`, data: null, byHand };
  }
  return { ...it, display: it.name };
}
