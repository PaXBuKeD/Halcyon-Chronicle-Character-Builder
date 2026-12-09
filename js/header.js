// Tally's character card at the top of the character's forum post (a Discord embed).
// Built from Sheet cells (v2.1 tab), so the DM tool (reads the Sheet) and the web (its own payload) make the same card.
const SHEET_URL = (id) => `https://docs.google.com/spreadsheets/d/${id}/edit?gid=359784640#gid=359784640`;
const clean = (s) => String(s ?? '').trim();
const isUrl = (s) => /^https:\/\/\S+\.\S+/.test(clean(s));

export function headerEmbed(c, sheetId) {
  const f = (name, value, inline = true) => (clean(value) && clean(value) !== '-' ? { name, value: clean(value).slice(0, 1000), inline } : null);
  const looks = [['ตา', c.F150], ['ผม', c.I150], ['ผิว', c.L150], ['สูง', c.F148], ['หนัก', c.I148]]
    .filter(([, v]) => clean(v)).map(([k, v]) => `${k} ${clean(v)}`).join(' · ');
  const e = {
    title: clean(c.C6) || 'Character',
    color: 0xc8963e,
    description: `สมาชิกของ The Halcyon Society${clean(c.T5) ? ` · ${clean(c.T5)}` : ''}`,
    fields: [
      f('Class & Level', c.T5),
      f('Species', c.T7),
      f('Background', c.AJ11),
      f('Gender', c.C150),
      f('Age', c.C148),
      f('Size', c.L148),
      f('รูปลักษณ์', looks, false),
      sheetId ? { name: 'Character Sheet', value: `[เปิด Sheet](${SHEET_URL(sheetId)})`, inline: false } : null,
    ].filter(Boolean),
    footer: { text: 'Tally · The Halcyon Society' },
    timestamp: new Date().toISOString(),
  };
  if (isUrl(c.C176)) e.image = { url: clean(c.C176) };
  if (isUrl(c.I176)) e.thumbnail = { url: clean(c.I176) };
  return e;
}
// a Discord user ID (or <@id>) makes a real mention; a plain name stays text
export const playerLine = (player, fallback) => {
  const raw = clean(player); const id = (raw.match(/^<@!?(\d{15,21})>$/) || raw.match(/^(\d{15,21})$/) || [])[1];
  if (id) return `**Player:** <@${id}>`;
  const p = raw.replace(/^@/, '');
  return `**Player:** ${p ? '@' + p : clean(fallback)}`;
};

// Forum tags for the character post (Discord allows at most 5 per post)
export const FORUM_TAGS = {
  tier: ['1572132445594189824', '1572132504280895659', '1572132641317191752', '1572132840408096838'],
  retire: '1572132999846174740',
  cls: {
    Artificer: '1577889486891647118', Barbarian: '1577889568190107752', Bard: '1577889679636701295',
    Cleric: '1577890023683129375', Druid: '1577890176951263242', Fighter: '1577890222681890876',
    Monk: '1577890375346159657', Paladin: '1577890550118617198', Ranger: '1577890624668041226',
    Rogue: '1577890691650953308',
    Sorcerer: '1577890809338925116', Warlock: '1577890891304275968', Wizard: '1577890999169056921',
  },
  gender: { Male: '1577891147186049074', Female: '1577891223950336172' },
};
export function forumTags(cells) {
  const parts = String(cells.T5 || '').split('/').map((x) => x.trim()).filter(Boolean)
    .map((x) => ({ name: Object.keys(FORUM_TAGS.cls).find((c) => new RegExp(`\\b${c}\\b`, 'i').test(x)) || '', lvl: Number((x.match(/(\d+)\D*$/) || [0, 0])[1]) }));
  const total = parts.reduce((s, p) => s + p.lvl, 0);
  const tags = [];
  if (total) tags.push(FORUM_TAGS.tier[total <= 4 ? 0 : total <= 10 ? 1 : total <= 16 ? 2 : 3]);
  const g = String(cells.C150 || '').trim().toLowerCase();
  const gid = /^(female|woman|หญิง)/.test(g) ? FORUM_TAGS.gender.Female : /^(male|man|ชาย)/.test(g) ? FORUM_TAGS.gender.Male : '';
  if (gid) tags.push(gid);
  for (const p of [...parts].sort((a, b) => b.lvl - a.lvl)) {
    const k = Object.keys(FORUM_TAGS.cls).find((c) => c.toLowerCase() === p.name.toLowerCase());
    const id = k && FORUM_TAGS.cls[k];
    if (id && !tags.includes(id) && tags.length < 5) tags.push(id);
  }
  return tags;
}
