// Lore from the campaign's Notion (Background and Species databases), read live through the
// Apps Script "lore" deployment (CONFIG.loreUrl). Lists are kept for 30 minutes in sessionStorage
// (Notion's picture links expire after an hour); page content is fetched when a detail is shown.
import { CONFIG } from './config.js';

const TTL = 30 * 60 * 1000;
const n = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
// "Everling (เอเวอร์ลิง)", "Amphiel / Half-Elf (...)", "Durveshi (...) — แคลนหนังหนา" -> English name
export const engName = (s) => String(s || '').split(/ \(| \/ | — /)[0].trim();
const ALIAS = { beastfolkcustom: 'เผ่าย่อยที่สร้างใหม่' };

const lists = {}; const pages = {}; const waiting = {};
export const loreOn = () => !!CONFIG.loreUrl;

function read(key) {
  try { const o = JSON.parse(sessionStorage.getItem(key) || 'null'); return o && Date.now() - o.at < TTL ? o.v : null; } catch { return null; }
}
function write(key, v) { try { sessionStorage.setItem(key, JSON.stringify({ at: Date.now(), v })); } catch { /* storage full or blocked */ } }
async function get(params) {
  const r = await fetch(`${CONFIG.loreUrl}?${new URLSearchParams(params)}`);
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j;
}

// kind: 'background' | 'species'. Resolves to the rows (or [] when lore is off or fails); onReady re-renders.
export function loadLore(kind, onReady) {
  if (!loreOn()) return Promise.resolve([]);
  if (lists[kind]) return Promise.resolve(lists[kind]);
  const c = read(`lore:${kind}`);
  if (c) { lists[kind] = c; return Promise.resolve(c); }
  if (!waiting[kind]) {
    waiting[kind] = get({ action: 'lore', kind }).then((j) => { lists[kind] = j.items; write(`lore:${kind}`, j.items); onReady?.(); return j.items; })
      .catch((e) => { lists[kind] = []; lists[`${kind}:error`] = e.message; return []; });
  }
  return waiting[kind];
}
export const loreError = (kind) => lists[`${kind}:error`] || '';
export const loreReady = (kind) => !!lists[kind];

// the Notion row of a campaign background / species (campaign.json entry)
export function loreOf(kind, camp) {
  const rows = lists[kind]; if (!rows || !camp) return null;
  const want = n(camp.display || String(camp.sheet || '').replace(/\s*\(.*$/, ''));
  if (kind === 'background') return rows.find((r) => n(r.props.Background) === want) || null;
  const alias = ALIAS[want];
  return rows.find((r) => r.props['ประเภท'] !== 'ภาพรวมเผ่า' && (alias ? String(r.props['ชื่อ']).startsWith(alias) : n(engName(r.props['ชื่อ'])) === want)) || null;
}
// species lineage ("สาย"): the overview row of its main species or clan
export function parentOf(row) {
  const p = row?.props?.['เผ่าหลักหรือแคลน']; if (!p || !lists.species) return null;
  return lists.species.find((r) => r.props['ประเภท'] === 'ภาพรวมเผ่า' && n(engName(r.props['ชื่อ'])) === n(p)) || null;
}
// group shown as a filter in the pickers
export const groupOf = (kind, row) => (row ? row.props[kind === 'background' ? 'หมวด' : 'กลุ่ม'] || '' : '');
export const picturesOf = (row) => [].concat(row?.props?.['ภาพ'] || []).filter((u) => /^https:\/\//.test(u));

export function loadPage(id) {
  if (pages[id]) return Promise.resolve(pages[id]);
  const c = read(`page:${id}`);
  if (c) { pages[id] = c; return Promise.resolve(c); }
  return get({ action: 'lorePage', id }).then((j) => { pages[id] = j.blocks; write(`page:${id}`, j.blocks); return j.blocks; });
}

// ---------- Notion blocks -> HTML (text escaped; only https links and pictures) ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COLORS = ['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'];
function rich(list) {
  return (list || []).map((t) => {
    let h = esc(t.x).replace(/\n/g, '<br>');
    if (t.b) h = `<b>${h}</b>`;
    if (t.i) h = `<i>${h}</i>`;
    const c = String(t.c || '').replace('_background', '');
    if (COLORS.includes(c)) h = `<span class="nc-${c}">${h}</span>`;
    if (t.h && /^https:\/\//.test(t.h)) h = `<a href="${esc(t.h)}" target="_blank" rel="noopener">${h}</a>`;
    return h;
  }).join('');
}
export function blocksHtml(blocks, opt = {}) {
  let h = ''; let list = null;
  const close = () => { if (list) { h += `</${list}>`; list = null; } };
  for (const b of blocks || []) {
    const kids = b.kids ? blocksHtml(b.kids, opt) : '';
    if (b.t === 'bulleted_list_item' || b.t === 'numbered_list_item') {
      const tag = b.t === 'bulleted_list_item' ? 'ul' : 'ol';
      if (list !== tag) { close(); h += `<${tag}>`; list = tag; }
      h += `<li>${rich(b.rich)}${kids}</li>`; continue;
    }
    close();
    if (b.t === 'paragraph') h += b.rich?.length ? `<p>${rich(b.rich)}</p>` : '';
    else if (/^heading_[123]$/.test(b.t)) h += `<h5>${rich(b.rich)}</h5>`;
    else if (b.t === 'quote') h += `<blockquote>${rich(b.rich)}${kids}</blockquote>`;
    else if (b.t === 'callout') h += `<div class="ncallout">${rich(b.rich)}${kids}</div>`;
    else if (b.t === 'toggle') h += `<details><summary>${rich(b.rich)}</summary><div class="entries">${kids}</div></details>`;
    else if (b.t === 'image' && !opt.noImages && /^https:\/\//.test(b.url || '')) h += `<img class="npic" loading="lazy" src="${esc(b.url)}" alt="">`;
    else if (b.t === 'column_list') h += kids.replace(/<div><\/div>/g, '') ? `<div class="ncols">${kids}</div>` : '';
    else if (b.t === 'column') h += `<div>${kids}</div>`;
    else if (b.t === 'divider') h += '<hr>';
    else if (kids) h += kids;
  }
  close();
  return h;
}
// fill every <div data-lore-id> inside el with its Notion page
export function hydrateLore(el) {
  if (!el) return;
  // overview of the main species / clan: loaded when it is opened
  el.querySelectorAll('details[data-lore-lazy]:not([data-wired])').forEach((dt) => {
    dt.dataset.wired = '1';
    dt.addEventListener('toggle', () => { const box = dt.querySelector('.loretext'); if (dt.open && box && !box.dataset.loreId) { box.dataset.loreId = dt.dataset.loreLazy; box.innerHTML = '<p class="muted">กำลังโหลด…</p>'; hydrateLore(dt); } });
  });
  el.querySelectorAll('[data-lore-id]:not([data-done])').forEach((box) => {
    box.dataset.done = '1';
    loadPage(box.dataset.loreId)
      .then((blocks) => { if (box.isConnected) box.innerHTML = blocksHtml(blocks, { noImages: box.dataset.noImages === '1' }) || '<p class="muted">หน้านี้ใน Notion ยังไม่มีเนื้อหา</p>'; })
      .catch((e) => { if (box.isConnected) box.innerHTML = `<p class="muted">โหลดจาก Notion ไม่ได้ (${esc(e.message)})</p>`; });
  });
}
