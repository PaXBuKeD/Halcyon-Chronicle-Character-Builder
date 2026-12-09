// Character card refresh (card.html): reads the card cells from the character's Sheet and builds the card for Tally.
import { headerEmbed } from './header.js';

// the card field with the player's "update the card from the Sheet" link (same name in the DM script: CARD_FIELD)
export const CARD_FIELD = 'การ์ดตัวละคร';
export const CARD_KEYS = ['C6', 'T5', 'T7', 'AJ11', 'C148', 'C150', 'AE5', 'F148', 'I148', 'L148', 'F150', 'I150', 'L150', 'C176', 'I176'];
export const sheetIdOfLink = (u) => (String(u || '').match(/\/d\/([\w-]{20,})/) || String(u || '').trim().match(/^([\w-]{30,})$/) || [])[1] || '';
export const threadIdOfLink = (u) => (String(u || '').match(/discord(?:app)?\.com\/channels\/[@\w]+\/(\d{17,20})/) || String(u || '').trim().match(/^(\d{17,20})$/) || [])[1] || '';

// one cell of the v2.1 tab, read without Google sign-in (the Sheet must be shared "Anyone with the link")
export async function readCell(id, a1, fetcher = fetch) {
  const r = await fetcher(`https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&headers=0&sheet=v2.1&range=${a1}`);
  if (!r.ok) throw new Error('http ' + r.status);
  const t = await r.text();
  if (/<html/i.test(t)) throw new Error('private');
  return t.trim().replace(/^"|"$/g, '').replace(/""/g, '"').trim();
}
export async function readCardCells(id, fetcher = fetch) {
  const vals = await Promise.all(CARD_KEYS.map((k) => readCell(id, k, fetcher)));
  return Object.fromEntries(CARD_KEYS.map((k, i) => [k, vals[i]]));
}

// the card from the Sheet; a picture link typed on the page wins over the Sheet's; the card keeps its link to this page
export function cardHeader(v, sheetId, { img = '', cardPage = '', threadId = '' } = {}) {
  const e = headerEmbed(img ? { ...v, C176: img } : v, sheetId);
  if (cardPage && threadId) e.fields.push({ name: CARD_FIELD, value: `[อัปเดตการ์ดจาก Sheet](${cardPage}?s=${sheetId}&t=${threadId})`, inline: false });
  return e;
}
