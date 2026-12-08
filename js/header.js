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
