// Builder screens. State lives in localStorage; every change re-renders from it.
import { CONFIG } from './config.js';
import { norm, key, spellFilter } from './data.js';
import { renderEntries, renderTags, tagsToText, esc } from './render.js';
import * as R from './rules.js';
import { equipmentOptions, itemsOfType, money, nonCoreItems, computeEquipment as equipFor } from './equip.js';
import { LEVEL5_ITEMS, PLUS1_WEAPONS, START5, magicItemOf } from './magicitems.js';
import { beastText, crNum, crText, formProblem } from './wildshape.js';
import { choiceOptions, featChoiceDefs, featExpertiseCount } from './featurechoices.js';
import { catalog, catalogEntry, customGood, listedPrice, shopState, sellPrice, sellsFull, lineCp, shopSummary, crafterPrice, repriceLog, priceText, itemNote } from './shop.js';
import { speciesTraits, backgroundTools, backgroundLangs, featCategory, featPrereqs, passes, nextState, activeCount } from './filters.js';
import { loadLore, loreOn, loreOf, parentOf, groupOf, picturesOf, hydrateLore, loreError, loreReady } from './lore.js';
import { build21Payload } from './sheet21.js';
import * as T from './tallysheet.js';
import * as Drafts from './drafts.js';
import { summaryText, classString, sheetFeatName, overflowText, decodeImport, picProblem } from './sheet.js';
import { BOXES, wrapLines } from './wrap.js';

// ?rebuild=<id>: the new version of a character that already has a sheet. Opened from Halcyon Desk, which left the starting state under its own key
// (the character being created here is not touched) and takes the result back on its Rebuild page.
const RB = (() => { try { return (/^[\w-]{15,80}$/.exec(new URLSearchParams(location.search).get('rebuild') || '') || [''])[0]; } catch { return ''; } })();
const LS = `halcyon-rebuild-${RB}`; // creating: see drafts.js
const rbBack = () => { const u = st?.rebuild?.back || ''; return /^https:\/\/paxbuked\.github\.io\/halcyon-desk\//.test(u) ? u : `${CONFIG.links.desk}#/${/^\d+$/.test(RB) ? 'c' : 't'}/${RB}/rebuild`; };
let db; let st; let tab = 'basics'; let atHome = false;
const $ = (s, el = document) => el.querySelector(s);

export function start(database) {
  db = database;
  if (RB) { try { st = JSON.parse(localStorage.getItem(LS)); } catch { st = null; } }
  else { const o = Drafts.init(); st = o.st; atHome = !st && !o.blank; if (o.blank) { st = R.newCharacter(); st.mode = 'create'; } }
  st = migrate(st || R.newCharacter());
  const back = T.takeLogin(); if (back && st.levels.length) tab = 'export'; // back from the Discord login
  if (!RB) importFromHash();
  if (RB && !st.rebuild) { atHome = true; $('#panel').innerHTML = `<section><h2>ไม่พบ Rebuild ที่ทำค้างไว้</h2><p>เริ่มจากแท็บ Rebuild ในหน้าตัวละครของ Halcyon Desk ในเบราว์เซอร์นี้</p><p><a class="btnlink" href="${esc(rbBack())}">ไป Halcyon Desk</a></p></section>`; return; }
  document.body.addEventListener('click', onClick);
  document.body.addEventListener('change', onChange);
  document.body.addEventListener('input', onInput);
  document.body.addEventListener('error', (ev) => { const i = ev.target; if (i.matches?.('img.preview')) { i.hidden = true; i.nextElementSibling.hidden = false; } }, true);
  window.addEventListener('storage', otherTab);
  window.addEventListener('popstate', onBack);
  try { render(); } catch (e) { // this one cannot be shown: keep it in the list and open the first page instead
    if (RB || atHome) throw e;
    console.error(e); Drafts.open(''); st = migrate(R.newCharacter()); atHome = true; render();
    alert('เปิดตัวละครที่ทำค้างไว้ไม่ได้ ข้อมูลอาจเสียหาย เลือกตัวอื่นหรือสร้างใหม่ได้จากหน้าแรก');
  }
  T.whoami().then(() => { showWho(); if (tab === 'export') render(); });
}
// The same character open in two tabs: this one takes over what the other saved, so an old copy never overwrites newer work
function otherTab(ev) {
  if (RB ? ev.key !== LS : !Drafts.idOf(ev.key)) return;
  if (RB || Drafts.idOf(ev.key) === Drafts.current()) {
    let o = null; try { o = JSON.parse(ev.newValue); } catch { /* not a draft */ }
    o = RB ? o : o?.st; if (!Array.isArray(o?.levels)) { if (!RB && !ev.newValue) { Drafts.open(''); st = R.newCharacter(); st.mode = 'create'; atHome = true; render(); } return; }
    st = migrate(o); render();
  } else if (atHome) render(); // the list on the first page
}
const showWho = () => { const w = $('#who'); if (w) w.innerHTML = T.headHtml(); };
// A damaged file or draft must not stop the page: whatever has the wrong shape goes back to the empty value of a new character
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const kind = (v) => (Array.isArray(v) ? 'list' : v === null ? 'null' : typeof v);
const LEVEL_LISTS = ['skills', 'subSkills', 'subDupSkills', 'subExpertise', 'expertise', 'mastery'], LEVEL_MAPS = ['spells', 'options', 'asi', 'fc', 'fsChoices', 'fightingStyle'];
function tidy(n, o) {
  const fit = (want, have) => { for (const [k, v] of Object.entries(want)) { if (v === null) { if (have[k] !== null && !isObj(have[k])) have[k] = null; } else if (typeof v === 'string' && typeof have[k] === 'number') have[k] = String(have[k]); else if (kind(have[k]) !== kind(v)) have[k] = v; else if (isObj(v)) fit(v, have[k]); } };
  // Ability scores: Standard Array keeps them as text ('15'), or '' while not chosen yet
  const own = isObj(o.base) ? o.base : {}, score = (v) => v === '' || (typeof v !== 'object' && typeof v !== 'boolean' && v !== undefined && Number.isFinite(+v));
  o.base = Object.fromEntries(Object.entries(n.base).map(([k, v]) => [k, score(own[k]) ? own[k] : o.abilityMethod === 'array' ? '' : v]));
  fit({ ...n, base: {} }, o);
  o.languages = o.languages.map((l) => (typeof l === 'string' ? l : ''));
  for (const k of ['seen', 'shop', 'grants', 'magicItem', 'rebuild']) if (o[k] !== undefined && !(k === 'seen' ? Array.isArray(o[k]) : isObj(o[k]))) delete o[k];
  if (o.shop?.log !== undefined) o.shop.log = Array.isArray(o.shop.log) ? o.shop.log.filter(isObj) : [];
  for (const m of [o.prepared, o.tools, o.langs]) for (const k in m) if (Array.isArray(m[k])) m[k] = m[k].filter((x) => typeof x === 'string'); else delete m[k];
  o.levels = o.levels.filter(isObj);
  for (const l of o.levels) {
    if (typeof l.cls !== 'string') l.cls = '';
    if (l.subclass !== undefined && typeof l.subclass !== 'string') delete l.subclass;
    for (const k of LEVEL_LISTS) if (l[k] !== undefined) { if (Array.isArray(l[k])) l[k] = l[k].filter((x) => typeof x === 'string'); else delete l[k]; }
    for (const k of LEVEL_MAPS) if (l[k] !== undefined && !isObj(l[k])) delete l[k];
    for (const m of [l.spells, l.options]) for (const k in m) if (Array.isArray(m[k])) m[k] = m[k].filter((x) => typeof x === 'string'); else delete m[k];
  }
  return o;
}
function migrate(o) {
  const n = R.newCharacter();
  o = tidy(n, { ...n, ...o, details: { ...n.details, ...(isObj(o.details) ? o.details : {}) }, prepared: { ...(isObj(o.prepared) ? o.prepared : {}) } });
  for (const l of o.levels || []) {
    if (l.spells?.prepared?.length) { o.prepared[l.cls] = [...new Set([...(o.prepared[l.cls] || []), ...l.spells.prepared])]; delete l.spells.prepared; }
  }
  // drafts of the level-up mode this site once had open as a build
  if (o.mode === 'levelup') o.mode = 'create';
  for (const k of ['lockedLevels', 'sheetCells', 'baseline', 'cardImg']) delete o[k];
  // drafts saved before 25 Dec 2026 may hold choices of a class level that is no longer there
  if (o.levels?.length) { try { R.pruneLevels(db, o); } catch { /* keep the draft as it is */ } }
  return o;
}
let told = false;
const isBlank = () => JSON.stringify(migrate({ ...st, mode: '', levels: st.levels.filter((l) => l.cls), start5: undefined, seen: undefined })) === JSON.stringify(migrate({ ...R.newCharacter(), mode: '' }));
function save() {
  let ok = true;
  if (RB) { try { localStorage.setItem(LS, JSON.stringify(st)); } catch { ok = false; } }
  else if (Drafts.current() || !isBlank()) ok = Drafts.put(st); // an untouched new character is not worth a place in the list
  if (!ok && !told) { told = true; alert('เบราว์เซอร์นี้เก็บตัวละครไม่ได้ (พื้นที่เต็มหรือปิดการเก็บข้อมูลไว้) ดาวน์โหลดไฟล์ตัวละคร (.json) เก็บไว้ก่อนปิดหน้านี้'); }
}
// Put another character on screen. The one that was open is already saved in the list.
function show(id, o) {
  if (T.tally.busy) { alert('Tally กำลังกรอก Sheet อยู่ รอให้เสร็จก่อน'); return; }
  const n = migrate(o); summaryText(db, n, R.derive(db, n), equipFor(db, n, R.derive(db, n))); // a file that cannot be worked out is refused before it is saved
  T.tally.done = null; T.tally.err = ''; Drafts.open(id); if (!id) fresh = `new${Date.now()}`; st = n; st.mode = 'create'; atHome = false; tab = 'basics'; fixShop(st); save(); render(); window.scrollTo(0, 0);
}
// Opened from the sheet ("เปิดในเว็บ" in the sheet's Builder tab): load the character saved in that sheet
function importFromHash() {
  let o = null;
  try { o = decodeImport(globalThis.location?.hash); } catch { alert('ลิงก์จาก Sheet ไม่สมบูรณ์ ลองกด "เปิดในเว็บ" ใน Sheet ใหม่'); }
  if (!o) return;
  Drafts.open(''); st = migrate(o.state); st.mode = 'create'; atHome = false; tab = 'basics'; save();
  try { history.replaceState(null, '', location.pathname + location.search); } catch { /* not in a browser */ }
}
function update(fn) { fn(st); fixShop(st); save(); render(); }
const isCrafter = (d) => (d.feats || []).some((f) => norm(f.name) === 'crafter');
function fixShop(s) {
  if (!s.shop?.log?.length) return;
  try { repriceLog(db, s.shop.log, isCrafter(R.derive(db, s))); } catch { /* prices stay as they are */ }
  capSales(s);
}
// Nothing can be sold more times than the character has it: taking a purchase out, or changing the starting gear, takes the sale back too
function capSales(s) {
  const log = s.shop?.log; if (!log?.some((l) => l.act === 'sell')) return;
  try {
    const own = new Map(); const k = (n) => norm(n) || String(n).toLowerCase().trim(), add = (n, q) => own.set(k(n), (own.get(k(n)) || 0) + q);
    const e = equipFor(db, s, R.derive(db, s));
    e.items.forEach((x) => add(x.name, x.qty)); for (const g of e.granted || []) if (!own.has(k(g.name))) add(g.name, 1);
    log.forEach((l) => { if (l.act === 'buy' && !l.service && !l.custom) add(l.name, l.qty); });
    s.shop.log = log.filter((l) => { if (l.act !== 'sell') return true; const left = own.get(k(l.name)) || 0; l.qty = Math.min(l.qty, left); own.set(k(l.name), left - l.qty); return l.qty > 0; });
  } catch { /* the list stays as it is */ }
}
// Forget the spells, tools and languages picked for a species or background that was changed
function dropSource(s, src, slot) {
  for (const id of Object.keys(s.grants || {})) if (id.startsWith(`${src}|`) || id.startsWith(`feat:${slot}|`)) delete s.grants[id];
  R.clearPicks(s, `${src}|`); R.clearPicks(s, `feat:${slot}|`);
}
// Starting gear picks (an instrument, a gaming set) belong to one class or background
const dropGearPicks = (s, k) => { for (const id of Object.keys(s.equipment?.picks || {})) if (id.startsWith(k)) delete s.equipment.picks[id]; };

// ---------- path helpers (data-path="levels.0.asi.mode") ----------
function getPath(o, p) { return p.split('.').reduce((a, k) => (a == null ? a : a[k]), o); }
function setPath(o, p, v) {
  const ks = p.split('.'); let x = o;
  ks.slice(0, -1).forEach((k, i) => { if (x[k] == null) x[k] = /^\d+$/.test(ks[i + 1]) ? [] : {}; x = x[k]; });
  x[ks[ks.length - 1]] = v;
}

// ---------- shared bits ----------
const R08 = () => db.campaign.r08.map(norm);
const star = (name) => (R08().includes(norm(name)) ? `<a class="r08" href="${CONFIG.links.r08}" target="_blank" title="ปรับกฎในแคมเปญนี้ ดู R08">*</a>` : '');
const book = (src) => `<span class="book" title="${esc(db.campaign.bookNames[src] || src)}">${esc(db.campaign.sourceAbbr[src] || src)}</span>`;
const details = (title, html, open = false) => `<details ${open ? 'open' : ''}><summary>${title}</summary><div class="entries">${html}</div></details>`;
const sel = (path, options, value, placeholder = '— เลือก —', attrs = '') =>
  `<select data-path="${path}" ${attrs || (/^levels\.\d+\.cls$/.test(path) ? `aria-label="Class ของ Level ${+path.split('.')[1] + 1}"` : '')}><option value="">${placeholder}</option>${options.map((o) => {
    const [v, l] = Array.isArray(o) ? o : [o, o];
    return `<option value="${esc(v)}" ${String(v) === String(value ?? '') ? 'selected' : ''}>${esc(l)}</option>`;
  }).join('')}</select>`;
const chips = (arr) => arr.map((x) => `<span class="chip">${x}</span>`).join(' ');
const btn = (label, action, data = '', cls = '') => `<button class="${cls}" data-action="${action}" ${data}>${label}</button>`;

// ---------- render ----------
let lastD = null;
// Spells picked before the class, subclass, level or spellbook changed, and that can no longer be picked
function spellChecks(d) {
  for (const c of d.spellcasting) {
    const extra = d.grants.filter((g) => g.owner === c.cls && g.kind === 'expanded').flatMap((g) => R.expandedSpells(db, g));
    const list = new Set([...spellFilter(db, `class=${c.listClass}`), ...extra].map((s) => norm(s.name)));
    const book = c.bookMax ? new Set([...c.chosen.book, ...d.grants.filter((g) => g.owner === c.cls && g.kind === 'known').flatMap((g) => g.picked || [])].map(norm)) : null;
    const why = (n, from, where) => { const s = db.spellByName.get(norm(n)); return !s || !from.has(norm(n)) ? `ไม่อยู่ใน${where}` : s.level > c.maxLevel ? `เป็น Spell Level ${s.level} ซึ่งสูงเกินไป` : ''; };
    for (const n of c.chosen.prepared) { const w = why(n, book || list, book ? 'ตำราเวทแล้ว' : `รายชื่อ Spell ของ ${c.cls}`); if (w) d.issues.push(`${c.cls}: เตรียม ${n} ไม่ได้ (${w}) เอาออกหรือเลือกใหม่`); }
    for (const [k, label] of [['cantrips', 'Cantrip'], ['book', 'Spell ในตำราเวท']]) for (const n of c.chosen[k]) { const w = why(n, list, `รายชื่อ Spell ของ ${c.cls}`); if (w) d.issues.push(`${c.cls}: ${label} ${n} ใช้ไม่ได้ (${w}) ให้เลือกใหม่`); }
  }
}
// Rules for a new character only (R01, C07). They stay out of rules.js because Halcyon Desk uses that file for characters of every Level.
const langLabel = (l) => (RARE_LANGUAGES.includes(l) ? `${l} (ภาษาหายาก)` : l);
const RARE_LANGUAGES = ['Abyssal', 'Celestial', 'Deep Speech', 'Druidic', 'Infernal', 'Primordial', 'Sylvan', "Thieves' Cant", 'Undercommon', 'Old Valdorish', 'Siderean'];
// Languages of a new character (C07): one of the species' own and one standard. A clan language is standard for its own clan and rare for everyone else.
const CLAN_LANGUAGES = ['Sharkai', 'Vorrkai', 'Gharkai', 'Tomakai', 'Harukkai', 'Kirikai', 'Nuukai', 'Oshkai', 'Tavakai', 'Veshi'];
function langRules() {
  const sp = R.campSpecies(db, st.species.sheet), all = db.campaign.languages, clan = (l) => CLAN_LANGUAGES.includes(l);
  const std = all.filter((l) => !RARE_LANGUAGES.includes(l) && !clan(l));
  // the Notion row now, else the copy in data/campaign.json ('*' = any standard language). null = the species has none written (Custom Lineage)
  const live = sp && !sp.langs?.includes('*') ? [].concat(loreOf('species', sp)?.props?.['ภาษาประจำเผ่า'] || []) : [];
  const own = live.length && live.every((l) => all.includes(l)) ? live : sp?.langs || null, any = !!own?.includes('*');
  const native = own ? all.filter((l) => own.includes(l) || (any && std.includes(l))) : null;
  return { sp, any, own: own?.filter((l) => l !== '*') || [], native, std: [...std, ...(native || []).filter(clan)] };
}
function langWarnings() {
  const L = (st.languages || []).filter(Boolean), { sp, native, std, any, own } = langRules(); if (!L.length) return [];
  const odd = L.filter((l) => !std.includes(l) && !native?.includes(l));
  if (odd.length) return [`ภาษา ${odd.join(' และ ')} เป็นภาษาหายาก เลือกได้เฉพาะที่เป็นภาษาประจำเผ่า (C07)`];
  if (!native || L.length < 2) return [];
  if (!L.some((l) => native.includes(l))) return [`ภาษา ${L.join(' และ ')}: ไม่มีภาษาประจำเผ่าของ ${sp.display} (${any ? 'ภาษามาตรฐานใดก็ได้' : own.join(' หรือ ')}) ต้องเลือกไว้ 1 ภาษา (C07)`];
  if (!L.some((l) => std.includes(l))) return [`ภาษา ${L.join(' และ ')}: เป็นภาษาประจำเผ่าที่หายากทั้งคู่ เลือกได้ 1 ภาษา อีก 1 ภาษาต้องเป็นภาษามาตรฐาน (C07)`];
  return [];
}
function langPick() {
  const { sp, any, own, native, std } = langRules();
  const pick = (i, label, group, list) => {
    const cur = st.languages[i] || '', free = (l) => !st.languages.includes(l) || l === cur, opt = (l) => `<option value="${esc(l)}" ${l === cur ? 'selected' : ''}>${esc(langLabel(l))}</option>`;
    const a = db.campaign.languages.filter((l) => list.includes(l) && free(l)), b = db.campaign.languages.filter((l) => !list.includes(l) && free(l));
    return `<label>${label} <select data-path="languages.${i}" aria-label="ภาษาที่ ${i + 1}: ${label}"><option value="">— เลือก —</option><optgroup label="${group}">${a.map(opt).join('')}</optgroup>${b.length ? `<optgroup label="ภาษาอื่น">${b.map(opt).join('')}</optgroup>` : ''}</select></label>`;
  };
  const say = !sp ? 'เลือก Species ก่อน แล้วเว็บจะบอกภาษาประจำเผ่า' : !native ? `${esc(sp.display)} ไม่มีภาษาประจำเผ่าเขียนไว้ ตกลงกับ DM ว่าใช้ภาษาไหน`
    : `ภาษาประจำเผ่าของ ${esc(sp.display)}: <b>${[...own.map(langLabel), any ? 'ภาษามาตรฐานใดก็ได้' : ''].filter(Boolean).map(esc).join('</b> หรือ <b>')}</b>${own.length + any > 1 ? ' (เลือก 1)' : ''}`;
  const w = langWarnings();
  return `<p id="nativelang">${say}</p><div class="row">${pick(0, 'ภาษาประจำเผ่า', native ? 'ภาษาประจำเผ่า' : 'ภาษามาตรฐาน', native || std)}${pick(1, 'ภาษามาตรฐาน', 'ภาษามาตรฐาน', std)}</div>${w.map((t) => `<p class="warn">${esc(t)}</p>`).join('')}`;
}
function startRules(d) {
  spellChecks(d);
  if (RB) return;
  if (!st.name?.trim()) d.issues.push('ชื่อตัวละคร: ยังไม่ได้ตั้ง');
  if (!['pointbuy', 'array'].includes(st.abilityMethod)) d.issues.push('Point Buy หรือ Standard Array: ยังไม่ได้เลือกวิธีกำหนดค่าเริ่มต้น'); // a file edited by hand
  for (const n of computeEquipment(d).notes) d.issues.push(`อุปกรณ์: ${n}`);
  const worn = wornAc(d), has = (k) => d.armorProf.some((x) => norm(x).startsWith(k));
  const bare = [worn.armor && !has(worn.armor.kind) && worn.armor.name, worn.shield && !has('shield') && 'Shield'].filter(Boolean);
  if (bare.length) d.warnings.push(`${bare.join(' และ ')}: ตัวละครไม่ได้ฝึกใช้ (ไม่มี Armor Training) ใส่แล้วไม่ได้ประโยชน์ตามกฎ ถ้ามาจาก Magic Item ควรเลือกชิ้นอื่น`);
  if (d.level >= 2 && d.level <= 4) d.issues.push('Class และ Level: ตัวละครใหม่เริ่มได้ที่ Level 1 หรือ Level 5 เท่านั้น (R01)');
  if (d.level >= 5 && !st.start5) d.issues.push('เงินและ DT ของ Level 5: ยังไม่ได้ติ๊กรับ 500 GP และ 40 DT');
  // nothing chosen yet: one "pick a Class" line is enough, the first Class picked fills every level
  if (st.levels.length > 1 && st.levels.every((l) => !l.cls)) d.issues = d.issues.filter((t) => !/^Level [2-9]: ยังไม่ได้เลือก Class/.test(t));
  d.warnings.push(...langWarnings());
}
// A new character is only reminded about steps already visited; the last step shows everything. (no list = an older draft or a rebuild: all visited)
const visited = (k) => !st.seen || tab === 'export' || k === tab || st.seen.includes(k);
function enterTab(k) {
  if (st.seen && !st.seen.includes(tab)) { st.seen.push(tab); save(); }
  tab = k; if (k === 'levels') foldDone(R.derive(db, st));
}
// After a redraw the keyboard stays where it was: the same control, found again by what it is
const AREAS = ['panel', 'side', 'tabs', 'nextbar'];
const spotKey = (e) => [e.tagName, e.id, JSON.stringify({ ...e.dataset }), /^(radio|checkbox)$/.test(e.type) ? e.value : '', Object.keys(e.dataset).length || e.id ? '' : e.textContent.slice(0, 30)].join('|');
function spotOf(e) { const a = e && AREAS.map((id) => $('#' + id)).find((x) => x?.contains(e)); return a && a !== e ? { area: a.id, tag: e.tagName, key: spotKey(e) } : null; }
function toSpot(p) {
  if (!p) return;
  const e = [...$('#' + p.area).querySelectorAll(p.tag)].find((x) => spotKey(x) === p.key);
  const to = !e ? (p.area === 'panel' ? $('#panel') : $('.step.on')) : e.disabled ? e.parentElement : e; // a button that just ran out (+ at its highest) must not hand the key press to its neighbour
  if (to && to !== e && to.tabIndex < 0) to.tabIndex = -1;
  to?.focus({ preventScroll: true });
}
// typing: everything but the page being typed on is drawn again
function render(typing = false) {
  const spot = spotOf(document.activeElement), shut = new Map([...$('#side').querySelectorAll('details')].map((x) => [x.firstElementChild.textContent.split(/[ (]/)[0], x.open]));
  draw(typing);
  $('#side').querySelectorAll('details').forEach((x) => { const o = shut.get(x.firstElementChild.textContent.split(/[ (]/)[0]); if (o !== undefined) x.open = o; });
  if ($('#modal').hidden) toSpot(spot);
  track();
}
// The browser's Back button walks through the site instead of leaving it: details -> list -> window closed -> the step before -> the first page.
// Every place seen gets its own entry in the browser's history. depth: 0 = a page, 1 = a window on top of it, 2 = its details (phones show those alone)
const place = () => { const m = $('#modal'); return { home: atHome, id: atHome || RB ? '' : Drafts.current() || fresh, tab: atHome ? '' : tab, depth: m.hidden ? 0 : m.classList.contains('showdetail') && innerWidth <= 700 ? 2 : 1 }; };
// a new character has no id until its first save: it goes by a name of its own until then, and `saved` tells which id it got
let fresh = `new${Date.now()}`; const saved = {};
const samePage = (a, b) => a.home === b.home && a.id === b.id && a.tab === b.tab, samePlace = (a, b) => samePage(a, b) && a.depth === b.depth;
let top = null, picker = null, quiet = false; // top: the entry we are on; picker: the open window; quiet: while going back
const stamp = (how, p) => { top = p; try { history[how]({ hc: p }, ''); } catch { /* the browser limits how often */ } };
const place0 = () => (RB ? '' : Drafts.current() || fresh); // the character in memory, also while the first page is on screen
function track() {
  if (quiet) return;
  const p = place();
  if (top?.id === fresh && p.id && p.id !== fresh && !saved[fresh]) { saved[fresh] = p.id; top = { ...top, id: p.id }; if (samePlace(p, top)) stamp('replaceState', top); }
  if (!top) { const was = history.state?.hc; stamp('replaceState', { ...p, n: was?.n || 0 }); try { history.scrollRestoration = 'manual'; } catch { /* older browser */ } return; }
  if (samePlace(p, top)) return;
  if (samePage(p, top) && p.depth < top.depth) stamp('replaceState', { ...p, n: top.n, spare: true }); // a window closed by its own button: this entry now shows the page below it
  else if (top.spare) stamp('replaceState', { ...p, n: top.n });
  else stamp('pushState', { ...p, n: top.n + 1 });
}
function onBack(ev) {
  if (!ev.state?.hc || !top) return;
  const to = { ...ev.state.hc }; to.id = saved[to.id] || to.id;
  const back = to.n < top.n, was = place(), stay = () => stamp('replaceState', { ...place(), n: to.n });
  quiet = true;
  try {
    if (was.depth) { // a window is open: Back goes from its details to its list, then closes it
      if (back) picker?.[was.depth === 2 ? 'list' : 'close']();
      return stay();
    }
    if (samePage(was, to)) return back ? (top = to, history.back()) : stay(); // an entry left by a closed window has nothing of its own to show: go on
    if (to.home) { save(); atHome = true; }
    else {
      if (atHome || to.id !== was.id) { const o = RB || to.id === place0() ? null : Drafts.load(to.id); atHome = !o && to.id !== place0(); if (o) show(to.id, o); }
      if (!atHome && (RB || place0() === to.id)) enterTab(to.tab);
    }
    render(); window.scrollTo(0, 0); stay();
  } catch (e) { console.error(e); atHome = !RB; render(); stay(); } finally { quiet = false; }
}
function draw(typing) {
  const d = R.derive(db, st); lastD = d; startRules(d);
  $('#side').innerHTML = sidebar(d);
  const m = modeOf();
  if (!m) { $('#tabs').innerHTML = ''; $('#side').innerHTML = ''; $('#nextbar').innerHTML = ''; $('#panel').innerHTML = landing(); return; }
  const tabs = [['basics', 'ข้อมูลและ Ability'], ['species', 'Species'], ['background', 'Background'], ['levels', 'Class และ Level'], ['prepare', 'เตรียม Spell'], ['equipment', 'อุปกรณ์'], ['shop', 'ร้านค้า'], ['details', 'ตัวตน'], ['export', 'ส่งออก']];
  // a rebuild keeps the gear, money and story already on the sheet
  if (RB) { for (const k of ['equipment', 'shop', 'details']) tabs.splice(tabs.findIndex(([x]) => x === k), 1); tabs[tabs.length - 1][1] = 'ตรวจและส่ง'; }
  if (!tabs.some(([k]) => k === tab)) tab = tabs[0][0];
  const todo = todoByTab(d);
  const at = tabs.findIndex(([k]) => k === tab);
  $('#tabs').innerHTML = `<div class="modebar">${RB ? `<a class="btnlink" href="${esc(rbBack())}">◀ Halcyon Desk</a>` : btn('⌂ หน้าแรก', 'home', '', 'home')}<span class="modename">${RB ? `Rebuild: ${esc(st.rebuild.name)} (Level ${st.rebuild.level})` : `<b>${esc(st.name || 'ตัวละครใหม่')}</b>${d.levelRows.length ? ` · HP ${d.hp.total || '-'} · AC ${wornAc(d).ac} · ${esc(classString(db, st, d))}` : ''}`}</span></div><div class="steps">`
    + tabs.map(([k, l], i) => { const n = visited(k) ? todo[k]?.length || 0 : 0, past = visited(k) && i < at && !n; return `<button class="step ${tab === k ? 'on' : ''} ${n ? 'need' : past ? 'done' : ''}" data-action="tab" data-tab="${k}" ${tab === k ? 'aria-current="step"' : ''}><span class="num">${past ? '✓' : i + 1}</span><span class="lbl">${l}</span>${n ? `<span class="cnt" title="ยังต้องทำ ${n} อย่าง">${n}</span>` : ''}</button>`; }).join('') + '</div>';
  // bottom bar: back / next and what is left on this page
  const prev = tabs[at - 1], next = tabs[at + 1], left = todo[tab] || [];
  $('#nextbar').innerHTML = `${prev ? `<button data-action="tab" data-tab="${prev[0]}">← ${prev[1]}</button>` : '<span></span>'}
    <span class="left ${left.length ? 'warn' : 'ok'}">${left.length ? `ขั้นนี้ยังเหลือ: ${esc(left[0])}${left.length > 1 ? ` (และอีก ${left.length - 1})` : ''}` : '✓ ขั้นนี้ครบแล้ว'}</span>
    ${next ? `<button class="primary" data-action="tab" data-tab="${next[0]}">ถัดไป: ${next[1]} →</button>` : '<span></span>'}`;
  if (typing) return;
  const P = { basics, species, background, levels, prepare, equipment, shop: shopPanel, details: detailsPanel, export: exportPanel }[tab];
  $('#panel').innerHTML = P(d);
  hydrateLore($('#panel'));
  try { document.querySelector('.step.on')?.scrollIntoView?.({ block: 'nearest', inline: 'center' }); } catch { /* not in a browser */ }
  // Notion lore for the species and background pages: loaded once, then the page is drawn again
  if (loreOn()) for (const k of ['species', 'background']) if (!loreReady(k)) loadLore(k, () => { if (['species', 'background'].includes(tab)) render(); });
}

// ---------- lore from Notion + rules from the book, as two tabs ----------
let loreSeq = 0;
function loreCard(kind, camp, rulesHtml, rulesLabel = 'กฎจากหนังสือ') {
  if (!loreOn()) return rulesHtml ? details(rulesLabel, rulesHtml, true) : '';
  const row = loreOf(kind, camp);
  const id = `lt${++loreSeq}`;
  let lore;
  if (!loreReady(kind)) lore = '<p class="muted">กำลังโหลดข้อมูลจาก Notion…</p>';
  else if (!row) lore = `<p class="muted">${loreError(kind) ? `โหลดจาก Notion ไม่ได้ (${esc(loreError(kind))})` : 'ไม่พบหน้านี้ใน Notion'}</p>`;
  else {
    const p = row.props; const pics = picturesOf(row); const par = parentOf(row);
    const thai = kind === 'species' ? String(p['ชื่อ'] || '').match(/\(([^)]*)\)/)?.[1] : '';
    const facts = kind === 'species'
      ? [['กลุ่ม', p['กลุ่ม']], ['ถิ่นกำเนิด', p['ถิ่นกำเนิดหลัก']], ['บ้านเกิด', [].concat(p['บ้านเกิด'] || []).join(', ')], ['Creature Type', p['Creature Type']]]
      : [['หมวด', p['หมวด']], ['ใช้ Stat ของ', p['ใช้ Stat ของ']]];
    lore = `<div class="lorehead">${thai ? `<span class="thai">${esc(thai)}</span>` : ''}<a class="notionlink" href="${esc(row.url)}" target="_blank" rel="noopener">เปิดใน Notion ↗</a></div>
      <div class="facts">${facts.filter(([, v]) => v).map(([k, v]) => `<span><small>${esc(k)}</small>${esc(v)}</span>`).join('')}</div>
      ${pics.length ? `<div class="lorepics">${pics.slice(0, 1).map((u) => `<img loading="lazy" src="${esc(u)}" alt="">`).join('')}</div>` : ''}
      <div class="loretext" data-lore-id="${esc(row.id)}" data-no-images="${pics.length ? 1 : 0}"><p class="muted">กำลังโหลด…</p></div>
      ${par ? `<details class="parent" data-lore-lazy="${esc(par.id)}"><summary>ภาพรวมของ ${esc(String(par.props['ชื่อ']).split(' (')[0])}</summary><div class="loretext"></div></details>` : ''}`;
  }
  return `<div class="lorecard"><div class="ltabs">
    <input type="radio" name="${id}" id="${id}b" checked><label for="${id}b">${rulesLabel}</label>
    <input type="radio" name="${id}" id="${id}a"><label for="${id}a">ในโลก Telluria</label>
    <div class="lpane la parchment">${lore}</div><div class="lpane lb">${rulesHtml || '<p class="muted">-</p>'}</div></div></div>`;
}

// Which page each open issue is fixed on (the step bar counts them; the sidebar list jumps there)
const SLOT_TAB = { bg: 'background', species: 'species' };
const OWNER_TAB = { bg: 'background', Background: 'background', species: 'species', Species: 'species' };
// the step that holds the control for this to-do item (a feat from the Background is answered on the Background step)
function issueTab(t, d) {
  if (/Magic Item|^เงินและ DT|^อุปกรณ์:/.test(t)) return 'equipment';
  if (/เตรียม/.test(t)) return 'prepare';
  if (/^ชื่อตัวละคร|^Point Buy|^Standard Array|^(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) เกิน/.test(t)) return 'basics';
  if (/^Species|^ภาษา|Size|เลือก Species/.test(t)) return 'species';
  if (/^Background|เลือก Background|\(Background\)/.test(t)) return 'background';
  const by = (label) => label && t.startsWith(label + ':');
  const feat = (d.feats || []).find((f) => SLOT_TAB[f.slot] && by(f.name)); if (feat && !/Spell ไม่ครบ/.test(t)) return SLOT_TAB[feat.slot];
  const open = [...(d.grants || []).filter((g) => !g.fixed), ...(d.toolChoices || []), ...(d.langChoices || [])].find((x) => by(x.label) && (x.picked || []).length < x.count);
  return (open && (OWNER_TAB[open.owner] || SLOT_TAB[open.slot])) || 'levels';
}
function todoByTab(d) {
  const out = {};
  for (const t of d.issues) { const k = issueTab(t, d); (out[k] = out[k] || []).push(t); }
  return out;
}
const TAB_NAMES = { basics: 'ข้อมูลและ Ability', species: 'Species', background: 'Background', levels: 'Class และ Level', prepare: 'เตรียม Spell', equipment: 'อุปกรณ์' };

// ---------- the front page: characters in progress, a new one, or Halcyon Desk for those already in play ----------
function modeOf() { return !atHome && (st.mode || st.levels?.length || st.name) ? 'create' : ''; }
const draftClass = (o) => Object.entries((o.levels || []).reduce((m, l) => (l.cls ? { ...m, [l.cls]: (m[l.cls] || 0) + 1 } : m), {})).map(([c, n]) => `${c} ${n}`).join(' / ') || 'ยังไม่มี Class';
function draftList() {
  const all = Drafts.list(); if (!all.length) return '';
  const when = (t) => (t ? new Date(t).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '');
  return `<h2>ตัวละครที่ทำค้างไว้ (${all.length})</h2><ul class="drafts">${all.map(({ id, at, st: o }) => `<li><div class="who"><b>${esc(o.name || 'ยังไม่มีชื่อ')}</b><span class="muted">${esc([o.species?.sheet, draftClass(o)].filter(Boolean).join(' · '))}</span><span class="muted">แก้ล่าสุด ${esc(when(at))}</span></div><div class="acts">${btn('ทำต่อ', 'openDraft', `data-id="${esc(id)}"`, 'primary')} ${btn('ลบ', 'delDraft', `data-id="${esc(id)}"`, 'danger')}</div></li>`).join('')}</ul>
    <p class="muted">เก็บอยู่ในเบราว์เซอร์นี้เท่านั้น จะย้ายเครื่องหรือกันหาย ให้เปิดตัวละครแล้วดาวน์โหลดไฟล์ (.json)</p>`;
}
function landing() {
  return `<section class="landing">${draftList()}<h2>จะทำอะไร</h2><div class="choices">
    <div class="choice"><h3>🆕 สร้างตัวละครใหม่</h3>
      <p>ทำทีละขั้น: Ability → Species → Background → Class → อุปกรณ์และร้านค้า → ตัวตน → ลง Google Sheet</p>
      <p><b>เริ่มที่ Level ไหน</b> <span class="muted">(ตามกฎ <a href="${CONFIG.links.r01}" target="_blank">R01</a> เปลี่ยนทีหลังได้)</span></p>
      <div class="startlv">${btn('<b>Level 1</b><small>ไล่ Level จากการเล่น</small>', 'startCreate', 'data-level="1"', 'primary')}
      ${btn(`<b>Level 5</b><small>ได้ ${START5.gp} GP, ${START5.dt} DT และ Magic Item 1 ชิ้น</small>`, 'startCreate', 'data-level="5"', 'primary')}</div>
      <p class="muted">มีไฟล์ตัวละคร (.json) ที่ทำค้างไว้: <label class="filebtn">📂 เปิดไฟล์ตัวละครมาทำต่อ<input type="file" accept=".json" data-action="upload"></label></p>
    </div>
    <div class="choice"><h3>🛠️ เล่นตัวละครที่มี Sheet แล้ว <span class="tag">Beta</span></h3>
      <p>ใช้เว็บ <b>Halcyon Desk</b> อัปเลเวล, เตรียม Spell และเปลี่ยนตัวเลือกตอน Rest, ซื้อขายของ และ Rebuild แล้วเว็บเขียนลง Sheet ให้</p>
      <p class="muted">สำหรับตัวละครที่ผ่านการตรวจแล้ว เข้าสู่ระบบด้วย Discord หรือเปิดจากลิงก์บนการ์ดหัวโพสต์ของตัวละคร ถ้ายังใช้ Sheet รุ่นเก่า ให้ Tally อัปเดตเป็น GSheet 2.1 ในไฟล์เดิมได้ (แนะนำให้สำรอง Sheet ไว้ก่อน)</p>
      <a class="btnlink primary" href="${CONFIG.links.desk}">เปิด Halcyon Desk →</a>
      <p class="warn">⚠ อยู่ในช่วง Beta ใช้ได้แต่อาจมี Bug ตรวจ Sheet หลังบันทึกทุกครั้ง ถ้าพบ Bug <a href="${CONFIG.links.bugs}" target="_blank" rel="noopener">รายงานได้เสมอ</a></p>
      <p class="muted">ไม่ใช้เว็บก็ได้ แก้ใน Sheet เองแล้วพิมพ์ <code>!update</code> ใน Discord</p></div></div></section>`;
}
// Druid: Wild Shape known forms (shown under the level cards)
function wildShapeCard(d) {
  const ws = d.wildShape; if (!ws) return '';
  const list = ws.chosen.map((n, i) => { const p = formProblem(ws.forms[i], ws); return `<span class="chip">${esc(n)}${p ? ` <span class="warn">(${esc(p)})</span>` : ''}</span>`; }).join(' ');
  return `<div class="card"><div class="cardhead"><b>Wild Shape: Beast form ที่รู้</b> <span class="muted">Druid ${ws.druidLevel} · ${ws.chosen.length}/${ws.count} form · CR สูงสุด ${crText(ws.maxCR)}${ws.moon ? ' (Circle of the Moon)' : ''} · ${ws.fly ? 'บินได้' : 'ห้ามมี Fly Speed'}</span></div>
    <p class="muted">เลือกจาก Beast ใน Monster Manual (2025) ไม่นับ Swarm เปลี่ยนได้ 1 form ทุกครั้งที่จบ Long Rest (ระหว่างเล่นเปลี่ยนใน Halcyon Desk ได้)</p>
    <div>${list || '<span class="warn">ยังไม่ได้เลือก</span>'}</div>${btn('เลือก Beast form', 'pickWildShape')}</div>`;
}
function sidebar(d) {
  const ab = R.ABIL.map((a) => `<div class="abil"><b>${R.ABIL_SHORT[a]}</b><span class="big">${d.ab[a].total}</span><span>${R.fmt(d.ab[a].mod)}</span>${d.saves.has(a) ? '<i title="Saving throw proficiency">●</i>' : ''}</div>`).join('');
  const hpRows = d.hp.rows.map((r) => `<tr><td>Lv ${r.charLevel}</td><td>${r.cls} ${r.classLevel}</td><td>${r.die} = ${r.dieVal}</td><td>${R.fmt(r.con)} CON</td><td>${r.bonus ? '+' + r.bonus : ''}</td><td><b>${r.val}</b></td></tr>`).join('');
  const jack = (d.classLevels.Bard || 0) >= 2 ? Math.floor(d.pb / 2) : 0; // Jack of All Trades
  const sk = R.SKILLS.map((s) => {
    const x = d.skills[s.name] || {}, has = x.exp ? 'Expertise' : x.prof ? 'Proficiency' : '';
    const b = d.ab[s.ab].mod + (x.exp ? 2 : x.prof ? 1 : 0) * d.pb + (has ? 0 : jack) + R.skillExtra(d, s.name);
    return `<li class="${has ? 'has' : ''}"><span class="dot" aria-hidden="true">${x.exp ? '◆' : x.prof ? '●' : '○'}</span><span>${s.name} <small>${R.ABIL_SHORT[s.ab]}</small>${has ? `<span class="sr"> ${has}</span>` : ''}</span><b>${R.fmt(b)}</b></li>`;
  }).join('');
  const spells = d.spellcasting.map((s) => {
    const parts = [`Cantrip ${s.chosen.cantrips.length}/${s.cantripsMax}`];
    if (s.bookMax) {
      const extra = d.grants.filter((g) => g.owner === s.cls && g.kind === 'known').reduce((a, g) => a + (g.picked?.length || 0), 0);
      parts.push(`ตำราเวท ${s.chosen.book.length + extra}/${s.bookMax + d.grants.filter((g) => g.owner === s.cls && g.kind === 'known').reduce((a, g) => a + (g.count || 1), 0)}`);
    }
    if (s.preparedMax) parts.push(`เตรียม ${s.chosen.prepared.length}/${s.preparedMax}`);
    return `<li><b>${s.cls}</b> (${R.ABIL_SHORT[s.ability] || ''}, Spell Lv สูงสุด ${s.maxLevel}): ${parts.join(' · ')}</li>`;
  }).join('');
  const always = d.grants.filter((g) => g.picked?.length).map((g) => `${g.picked.join(', ')} <span class="muted">(${esc(g.label)})</span>`).join('<br>');
  const slots = d.slots.length ? d.slots.map((n, i) => `Lv${i + 1}×${n}`).join(' ') : '';
  const todo = todoByTab(d), open = Object.keys(TAB_NAMES).filter((k) => todo[k] && visited(k)), later = Object.keys(TAB_NAMES).filter((k) => todo[k] && !visited(k));
  const wait = later.length ? `<p class="later">ขั้นถัดไป: ${later.map((k) => TAB_NAMES[k]).join(', ')}</p>` : '';
  const todoBox = !open.length && later.length ? `<div class="todo done">✓ ขั้นที่เปิดแล้วครบทุกข้อ${wait}</div>` : d.issues.length
    ? `<div class="todo"><b>ยังต้องทำ ${open.reduce((n, k) => n + todo[k].length, 0)} อย่าง</b>${open.map((k) => [k, todo[k]]).map(([k, list]) => `<div class="tgrp">${esc(TAB_NAMES[k] || k)}</div>${list.map((t) => `<button class="titem" data-action="tab" data-tab="${k}">${esc(t)}</button>`).join('')}`).join('')}${wait}</div>`
    : '<div class="todo done">✓ เลือกครบทุกขั้นแล้ว</div>';
  const files = `<div class="jsonbar"><button data-action="tab" data-tab="export">📤 ${RB ? 'ตรวจและส่ง' : 'ไปหน้าส่งออก'}</button> ${btn('💾 ดาวน์โหลดไฟล์ตัวละคร (.json)', 'download')}</div>`;
  return `<h3 class="who">${esc(st.name || 'ตัวละครใหม่')}</h3>
  <div class="muted">${d.levelRows.length ? esc(classString(db, st, d)) : 'ยังไม่มี Class'} · Level ${d.level}</div>
  <div class="muted">${esc(d.race?._camp?.display || '')}${st.background.sheet ? ' · ' + esc(st.background.sheet) : ''}</div>
  <div class="stats">
    <div><span>HP</span><b>${d.hp.total || '-'}</b></div>
    ${(() => { const a = wornAc(d); return `<div title="${esc(a.note)}"><span>AC</span><b>${a.ac}</b></div>`; })()}
    <div><span>Prof.</span><b>${R.fmt(d.pb)}</b></div>
    ${(() => { const a = R.initiative(d); return `<div title="${esc(['DEX ' + R.fmt(d.ab.dex.mod), ...a.parts.map(([n, v]) => `${n} ${R.fmt(v)}`), ...(a.adv ? ['Advantage'] : [])].join(' · '))}"><span>Init.</span><b>${R.fmt(a.total)}${a.adv ? '<sup title="Advantage">A</sup>' : ''}</b></div>`; })()}
    ${(() => { const p = armorSlow(d), n = [d.speedNote, p && `${p} −10 (Strength ไม่ถึง)`].filter(Boolean).join(', '); return `<div${n ? ` title="${esc(n)}"` : ''}><span>Speed</span><b>${esc(speedOf(d))}</b></div>`; })()}
  </div>
  <div class="abils">${ab}</div>
  ${todoBox}${files}
  ${d.hp.rows.length ? details(`HP ${d.hp.total} มาจากไหน`, `<table class="tbl small">${hpRows}</table><p class="muted">Level 1 ได้ Hit Die เต็ม Level ต่อไปใช้ค่าเฉลี่ย (ตามที่ Sheet คำนวณ)</p>`) : ''}
  ${details('AC', d.acOptions.map((o) => `<div>${esc(o.label)}: <b>${o.ac}</b></div>`).join('') + '<p class="muted">เกราะที่สวมดูในหน้าอุปกรณ์ Sheet จะคิด AC จากเกราะที่เลือกในช่อง Equipped Items</p>')}
  ${details(`Skill (ถนัด ${Object.keys(d.skills).length})`, `<ul class="skills">${sk}</ul><p class="muted">● Proficiency · ◆ Expertise${jack ? ' · รวม Jack of All Trades แล้ว' : ''}</p>`, true)}
  ${spells ? details('Spell', `<ul>${spells}</ul>${slots ? `<p>Spell Slot: ${slots}</p>` : ''}${d.pact ? `<p>Pact Slot: ${d.pact.count} ช่อง Lv${d.pact.level}</p>` : ''}${always ? `<p><b>Spell จาก Species/Feat/Subclass</b><br>${always}</p>` : ''}`, true) : ''}
  ${d.feats.length ? details(`Feat (${d.feats.length})`, `<ul>${d.feats.map((f) => `<li>${esc(featLabel(f))}${star(f.name)} <span class="muted">(${esc(f.from)})</span></li>`).join('')}</ul>`) : ''}
  ${d.warnings.length ? `<details class="dmcheck"><summary>DM ตรวจ ${d.warnings.length} เรื่อง <span class="muted">(ไม่ต้องแก้ แค่แจ้ง DM)</span></summary><ul>${d.warnings.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></details>` : ''}`;
}

// ---------- 1. basics & abilities ----------
function basics(d) {
  const method = st.abilityMethod;
  const costNow = R.ABIL.reduce((a, k) => a + (R.POINT_BUY_COST[st.base[k]] ?? 0), 0);
  const rows = R.ABIL.map((a) => {
    const t = d.ab[a];
    const v = +st.base[a];
    const canUp = v < 15 && costNow - (R.POINT_BUY_COST[v] ?? 0) + (R.POINT_BUY_COST[v + 1] ?? 99) <= 27;
    const input = method === 'pointbuy'
      ? `<span class="pb">${btn('−', 'pb', `data-ab="${a}" data-d="-1" ${v <= 8 ? 'disabled' : ''}`)}<b class="pbv">${v}</b>${btn('+', 'pb', `data-ab="${a}" data-d="1" ${canUp ? '' : 'disabled'}`)}<span class="muted">${R.POINT_BUY_COST[v] ?? '?'} แต้ม</span></span>`
      : method === 'array' ? sel(`base.${a}`, R.STANDARD_ARRAY.filter((n) => +st.base[a] === n || R.STANDARD_ARRAY.filter((x) => x === n).length > R.ABIL.filter((k) => +st.base[k] === n).length).map(String), st.base[a], '-')
        : `<input type="number" min="3" max="20" data-path="base.${a}" value="${st.base[a]}">`;
    return `<tr><td><b>${R.ABIL_FULL[a]}</b></td><td>${input}</td><td class="wide">${t.bg ? '+' + t.bg : ''}</td><td class="wide">${t.asi ? '+' + t.asi : ''}</td><td class="wide">${t.feat ? '+' + t.feat : ''}</td><td class="narrow">${t.bg + t.asi + t.feat ? '+' + (t.bg + t.asi + t.feat) : ''}</td><td class="big">${t.total}</td><td>${R.fmt(t.mod)}</td></tr>`;
  }).join('');
  const cost = R.ABIL.reduce((a, k) => a + (R.POINT_BUY_COST[st.base[k]] ?? 0), 0);
  return `
  <section><h2>ข้อมูลตัวละคร</h2>
    <label>ชื่อตัวละคร <input data-path="name" maxlength="100" value="${esc(st.name)}"></label>
    <label>ชื่อผู้เล่น <input data-path="player" maxlength="100" value="${esc(st.player)}"></label>
    ${RB ? '' : `<p class="muted">เริ่มที่ Level 1 หรือ Level 5 ก็ได้ (ดู <a href="${CONFIG.links.r01}" target="_blank">R01</a>) สลับได้ในหน้า Class และ Level</p>`}
  </section>
  <section><h2>Ability Score</h2>
    <div class="row">${['pointbuy', 'array'].map((m) => `<label class="radio"><input type="radio" name="am" data-path="abilityMethod" value="${m}" ${method === m ? 'checked' : ''}> ${m === 'pointbuy' ? 'Point Buy (27 แต้ม)' : 'Standard Array (15, 14, 13, 12, 10, 8)'}</label>`).join('')}</div>
    ${method === 'pointbuy' ? `<p>ใช้ไป <b>${cost}</b>/27 แต้ม · เหลือ <b class="${27 - cost ? 'warn' : 'ok'}">${27 - cost}</b> แต้ม <span class="muted">(ค่า 8–15)</span></p>` : ''}
    <table class="tbl abtable"><tr><th></th><th>ค่าเริ่มต้น</th><th class="wide">Background</th><th class="wide">ASI</th><th class="wide">Feat</th><th class="narrow">เพิ่ม</th><th>รวม</th><th>Mod</th></tr>${rows}</table>
    <p class="muted">Species ไม่ให้ค่า Ability Score เพิ่ม (กฎแคมเปญ) ค่าที่เพิ่มจาก Background เลือกในหน้า Background ค่าไหนเกิน 20 ไม่ได้</p>
  </section>`;
}

// ---------- 2. species ----------
function species(d) {
  const sp = R.campSpecies(db, st.species.sheet);
  const race = d.race;
  let html = `<section><h2>Species</h2>
    <button data-action="pickSpecies">${sp ? 'เปลี่ยน Species' : 'เลือก Species'}</button>
    ${sp ? `<h3>${esc(sp.display)} <span class="muted">ใช้ stat ของ ${esc(race?._versionName || sp.race)}${race?._subName ? ' (' + esc(race._subName) + ')' : ''}</span> ${book(sp.source)}</h3>` : '<p class="muted">ยังไม่ได้เลือก</p>'}`;
  if (sp) html += loreCard('species', sp, race ? renderEntries(race.entries || []) : '', 'Trait (กฎ)');
  if (sp && race) {
    if (sp.chooseVersion && !sp.options.length) {
      const vers = R.speciesVersions(db, sp);
      html += `<label>เลือกสาย ${sel('species.version', vers.map((v) => v._versionName), st.species.version)}</label>`;
    }
    if (sp.options.length) {
      const enh = R.speciesPicks(sp, d.level, st.species.option);
      html += `<label>ตัวเลือกของเผ่า ${sel('species.option', enh.first.includes(st.species.option) || !st.species.option ? enh.first : [...enh.first, st.species.option], st.species.option)}</label>`;
      if (enh.second) html += `<label>ตัวเลือกของเผ่าอย่างที่สอง (Level 5) ${sel('species.choices.option2', enh.second, st.species.choices?.option2)}</label>`;
      if (sp.chooseVersion) {
        const vers = R.speciesVersions(db, sp);
        html += `<label>สายตาม stat ในหนังสือ ${sel('species.version', vers.map((v) => v._versionName), st.species.version)}</label>`;
      }
    }
    const sizes = race.size || [];
    if (sizes.length > 1) html += `<label>Size ${sel('species.size', sizes.map((s) => [s, { S: 'Small', M: 'Medium' }[s] || s]), st.species.size)}</label>`;
    // skills
    const skc = (race.skillProficiencies || []).find((s) => s.choose || s.any);
    const orTool = race.skillOrTool && d.toolChoices.find((c) => c.id === 'species|stl');
    if (skc) html += skillPicker('species.choices.skills', Math.max(0, (skc.choose?.count || skc.any || 1) - (orTool?.picked.length || 0)), skc.choose?.from?.map(R.skillName), `Skill จาก Species${orTool ? ' (เลือก Tool แทนได้ รวม 1 อย่าง)' : ''}`);
    // feat (Human Versatile, Custom Lineage)
    const featGrant = (race.feats || [])[0];
    if (featGrant || sp.race === 'Custom Lineage') {
      const lists = sp.race === 'Custom Lineage' ? ['originFeats', 'feats2014Lineage'] : ['originFeats'];
      html += featChooser('species.choices.feat', st.species.choices.feat, lists, 'Feat จาก Species', 'species');
    }
    html += grantsUI(d, (g) => g.owner === 'Species');
    html += profUI(d, (x) => x.owner === 'species');
  }
  html += `</section><section><h2>ภาษา</h2><p>รู้ภาษา Common และเลือกเพิ่มอีก 2 ภาษา คือภาษาประจำเผ่า 1 และภาษามาตรฐาน 1 (ดู <a href="${CONFIG.links.c07}" target="_blank" rel="noopener">C07</a>)</p>
    ${langPick()}
    ${d.extraLanguages.length ? `<p>ภาษาที่ได้เพิ่มจาก Class / Background / Feat / Subclass: ${d.extraLanguages.map((x) => `<b>${esc(x.name)}</b> <span class="muted">(${esc(x.from)})</span>`).join(', ')}</p>` : ''}</section>`;
  return html;
}

// ---------- 3. background ----------
function background(d) {
  const bg = d.bg;
  let html = `<section><h2>Background</h2><button data-action="pickBackground">${bg ? 'เปลี่ยน Background' : 'เลือก Background'}</button>`;
  if (bg) {
    const cb = bg._camp;
    html += `<h3>${esc(cb.display)} <span class="muted">ใช้ stat ของ ${esc(bg.name)}</span> ${book(bg.source)}</h3>`;
    html += loreCard('background', cb, renderEntries(bg.entries || []));
    // ASI
    const abs = R.bgAbilities(bg);
    const mode = st.background.asiMode || '21';
    html += `<h4>เพิ่ม Ability Score (เลือกจาก ${abs.map((a) => R.ABIL_SHORT[a]).join(', ')})</h4>
      <label class="radio"><input type="radio" name="bgm" data-path="background.asiMode" value="21" ${mode === '21' ? 'checked' : ''}> +2 กับ +1</label>
      <label class="radio"><input type="radio" name="bgm" data-path="background.asiMode" value="111" ${mode === '111' ? 'checked' : ''}> +1 สามค่า</label><div class="row">`;
    const cur = st.background.asi || {};
    if (mode === '21') {
      const two = Object.keys(cur).find((k) => +cur[k] === 2) || ''; const one = Object.keys(cur).find((k) => +cur[k] === 1) || '';
      html += `<label>+2 ${sel('bg.asi2', abs.filter((a) => a !== one).map((a) => [a, R.ABIL_FULL[a]]), two, '-', 'data-special="bgasi"')}</label>
               <label>+1 ${sel('bg.asi1', abs.filter((a) => a !== two).map((a) => [a, R.ABIL_FULL[a]]), one, '-', 'data-special="bgasi"')}</label>`;
    } else {
      html += abs.map((a) => `<label class="radio"><input type="checkbox" data-special="bgasi3" value="${a}" ${+cur[a] === 1 ? 'checked' : ''}> ${R.ABIL_FULL[a]}</label>`).join('');
    }
    html += '</div>';
    // skills & tools
    html += `<h4>Skill</h4><p>${chips(R.bgSkills(bg))}</p>`;
    const skc = R.bgSkillChoice(bg);
    if (skc) html += skillPicker('background.choices.skills', skc.count, skc.from, 'เลือก Skill เพิ่ม');
    const pu = profUI(d, (x) => x.owner === 'bg');
    if (pu) html += `<h4>Tool และภาษา</h4>${pu}${d.toolChoices.some((c) => c.owner === 'bg' && c.def) ? '<p class="muted">Tool ของ Background นี้มาจากเล่มอื่น เปลี่ยนเป็น Tool ใดก็ได้จาก Player\'s Handbook (2024) แทนได้ (กฎ C05 ข้อ 3)</p>' : ''}`;
    // feat
    const opts = R.bgFeatOptions(db, bg);
    if (opts.length === 1 && opts[0].fixed) {
      const f = opts[0].fixed;
      html += `<h4>Origin Feat</h4><p><b>${esc(sheetFeatName(db, f))}</b>${star(f.name)} ${book(f.source)}</p>`;
      const bad = R.bgFeatProblem(db, st, d, bg);
      if (bad) html += `<p class="warn">Background นี้ใช้กับ Species ของตัวละครไม่ได้: ${esc(bad)} ให้เปลี่ยน Background หรือ Species</p>`;
      html += featSubChoices({ ...f, choices: st.background.featChoices || {} }, 'background.featChoices', d, 'bg');
    } else if (opts.length) {
      const lists = [...new Set(opts.map((o) => o.list).filter(Boolean))];
      const fixed = opts.filter((o) => o.fixed).map((o) => o.fixed);
      html += featChooser('background.feat', st.background.feat, lists, `Origin Feat (เลือก${fixed.length ? ' ' + fixed.map((f) => f.name).join(' หรือ ') + ' หรือ' : ''} จากรายการ)`, 'bg', fixed);
    }
  }
  return html + '</section>';
}

// ---------- feats ----------
// Feat name as the sheet shows it ("Magic Initiate (Druid)"); fighting styles without the "Fighting Style:" prefix
const featLabel = (f) => (f.sheet && f.sheet !== f.name && !/^Fighting Style: /.test(f.sheet) ? f.sheet : f.name + (f.variant && !f.sheet ? ` (${f.variant})` : ''));
function featChooser(path, cur, lists, title, slot, extraFixed = []) {
  let h = `<h4>${title}</h4><button data-action="pickFeat" data-path="${path}" data-slot="${esc(slot)}" data-lists="${lists.join(',')}" data-extra='${esc(JSON.stringify(extraFixed))}'>${cur ? 'เปลี่ยน Feat' : 'เลือก Feat'}</button> `;
  if (cur) {
    h += `<b>${esc(featLabel(cur))}</b>${star(cur.name)} ${cur.source ? book(cur.source) : ''}`;
    const choicesPath = path.endsWith('.feat') ? path.replace(/\.feat$/, '.featChoices') : path + 'Choices';
    h += featSubChoices({ ...cur, choices: getPath(st, choicesPath) || {} }, choicesPath, null, slot);
  }
  return h;
}
function featSubChoices(f, path, d, slot) {
  const fd = R.getFeat(db, f);
  if (!fd) return f.source ? '' : '<p class="muted">Feat นี้ไม่มีรายละเอียดในเว็บ ดูรายละเอียดในหนังสือ</p>';
  let h = '';
  const choose = fd.ability?.find((x) => x.choose)?.choose;
  if (choose) h += `<label>เพิ่ม +${choose.amount || 1} ให้ ${sel(`${path}.ability`, choose.from.map((a) => [a, R.ABIL_FULL[a]]), f.choices.ability)}</label>`;
  const dd = d || R.derive(db, st);
  const stl = fd.skillToolLanguageProficiencies?.[0]?.choose?.[0] || fd.skillProficiencies?.find((s) => s.choose || s.any);
  if (stl) {
    let count = stl.count || stl.choose?.count || stl.any || 1;
    const from = stl.choose?.from?.map(R.skillName) || (stl.from && !stl.from.includes('anySkill') ? stl.from.map(R.skillName) : null);
    // Skilled: the picks are shared between skills and tools (tool picker below)
    const shared = stl.from?.includes('anyTool') ? dd.toolChoices.find((c) => c.id === `feat:${slot}|stl`) : null;
    if (shared) count = Math.max(0, count - shared.picked.length);
    h += skillPicker(`${path}.skills`, count, from, `Skill จาก ${fd.name}${shared ? ` (เลือก Tool แทนได้ รวม ${stl.count || 1} อย่าง)` : ''}`);
  }
  // Expertise in a skill you are proficient in (Skill Expert, Prodigy, Boon of Skill...)
  const ne = featExpertiseCount(fd);
  if (ne) h += skillPicker(`${path}.expertise`, ne, R.SKILLS.map((x) => x.name).filter((n) => dd.skills[n]?.prof), `Expertise จาก ${fd.name} (เลือกจาก Skill ที่มี proficiency)`);
  // Resistance, Maneuvers / Metamagic, the feat's version, damage type, school...
  for (const c of featChoiceDefs(fd, db)) {
    const cur = f.choices?.x?.[c.id] || [];
    const opts = c.options.map((o) => [o, String(o).replace(/^(Maneuver|Metamagic): /, '')]);
    h += `<label>${esc(c.label)}${c.count > 1 ? ` (เลือก ${c.count})` : ''} ${Array.from({ length: c.count }, (_, k) => sel(`${path}.x.${c.id}.${k}`, opts, cur[k])).join(' ')}</label>`;
  }
  const named = (fd.additionalSpells || []).filter((o) => o.name);
  if (named.length > 1 && !f.variant) h += `<label>รายชื่อ Spell ${sel(`${path}.spellOption`, named.map((o) => o.name), f.choices.spellOption)}</label>`;
  const sa = R.featSpellAbilityChoices({ data: fd, choices: f.choices || {}, variant: f.variant });
  if (sa) h += `<label>Ability ที่ใช้ร่าย Spell ของ Feat นี้ ${sel(`${path}.spellAbility`, sa.map((a) => [a, R.ABIL_FULL[a]]), f.choices.spellAbility)}</label>`;
  h += grantsUI(dd, (g) => g.owner === 'Feat' && g.slot === slot);
  h += profUI(dd, (x) => x.owner === 'feat' && x.slot === slot);
  h += details(`อ่าน ${esc(fd.name)}`, renderEntries(fd.entries || []));
  return h;
}

// ---------- skills ----------
function skillPicker(path, count, from, title) {
  const cur = getPath(st, path) || [];
  const list = from || R.SKILLS.map((s) => s.name);
  const expertise = /\.(expertise|subExpertise)$/.test(path);
  // Skills that another feature already gives can't be picked again (2024 rules: no benefit from a duplicate)
  const owned = (s) => { const x = (lastD || R.derive(db, st)).skills[s]; if (!x || expertise) return null; const other = x.keys.map((k, i) => (k !== path ? x.from[i] : null)).filter(Boolean); return other.length ? other.join(', ') : null; };
  return `<div class="pick"><b>${title}</b> (เลือก ${count}) <span class="muted">${cur.length}/${count}</span><div class="checks">${list.map((s) => {
    const o = owned(s); const on = cur.includes(s);
    return `<label class="radio ${o && !on ? 'dim' : ''}" ${o ? `title="มีแล้วจาก ${esc(o)}"` : ''}><input type="checkbox" data-multi="${path}" data-max="${count}" value="${esc(s)}" ${on ? 'checked' : ''} ${o && !on ? 'disabled' : ''}> ${esc(s)}${o ? ` <small class="${on ? 'warn' : 'muted'}">(${on ? 'ซ้ำกับ ' : 'มีแล้ว: '}${esc(o)})</small>` : ''}</label>`;
  }).join('')}</div></div>`;
}

// ---------- spell grants (species, feat, subclass) ----------
const SCH = { A: 'Abjuration', C: 'Conjuration', D: 'Divination', E: 'Enchantment', V: 'Evocation', I: 'Illusion', N: 'Necromancy', T: 'Transmutation' };
function prettyFilter(f) {
  if (!f) return '';
  const p = Object.fromEntries(f.split('|').map((x) => x.split('=')));
  const lv = (p.level || '').split(';').map((x) => (x === '0' ? 'Cantrip' : 'Lv ' + x)).join('/');
  return [p.class && `Spell ของ ${p.class}`, p.school && `สำนัก ${p.school.split(';').map((x) => SCH[x] || x).join('/')}`, lv].filter(Boolean).join(' · ');
}
function grantsUI(d, filter) {
  const gs = d.grants.filter(filter);
  if (!gs.length) return '';
  return `<div class="grants"><b>Spell ที่ได้</b><ul>${gs.map((g) => {
    const kind = { known: 'รู้', prepared: 'เตรียมไว้เสมอ', innate: 'ร่ายได้โดยไม่ใช้ slot', expanded: 'เพิ่มในรายชื่อ Spell' }[g.kind];
    if (g.fixed) return `<li>${esc(g.fixed[0])}${star(g.fixed[0])} <span class="muted">(${g.toBook ? 'ลงตำราเวทให้' : kind}, Lv ${g.level})</span></li>`;
    if (g.kind === 'expanded') return `<li class="muted">เพิ่มในรายชื่อ Spell: ${esc(prettyFilter(g.all))}</li>`;
    return `<li>เลือก ${g.count} (${esc(g.choose ? prettyFilter(g.choose).replace(/Cantrip\/?/, g.toBook ? '' : 'Cantrip/') : g.from?.join(', '))}) <span class="muted">${g.toBook ? 'เพิ่มลงตำราเวท' : kind}</span>: ${(g.picked || []).map((n) => `<b>${esc(n)}</b>${star(n)}`).join(', ') || '<i>ยังไม่เลือก</i>'} ${btn('เลือก', 'pickGrant', `data-id="${esc(g.id)}"`)}</li>`;
  }).join('')}</ul></div>`;
}

// ---------- tools and languages (background, species, class, feat, subclass) ----------
function profUI(d, filter) {
  const fixedT = d.tools.filter((x) => !x.id && filter(x)); const veh = d.vehicles.filter(filter);
  const fixedL = d.extraLanguages.filter((x) => !x.id && filter(x));
  const tc = d.toolChoices.filter(filter); const lc = d.langChoices.filter(filter);
  if (!fixedT.length && !veh.length && !fixedL.length && !tc.length && !lc.length) return '';
  const fixed = (label, xs) => (xs.length ? `<li>${label}: ${xs.map((x) => `<b>${esc(x.name)}</b>`).join(', ')} <span class="muted">(${esc([...new Set(xs.map((x) => x.from))].join(', '))})</span></li>` : '');
  const choice = (c, kind, action) => {
    const head = c.shared ? `เลือก ${kind} แทนได้ (เหลือ ${c.count})` : `เลือก ${kind} ${c.count}`;
    const btnH = c.count || c.picked.length ? btn('เลือก', action, `data-id="${esc(c.id)}"`) : '';
    return `<li>${head} <span class="muted">(${esc(c.what)})</span>: ${c.picked.map((n) => `<b>${esc(n)}</b>`).join(', ') || '<i>ยังไม่เลือก</i>'} ${btnH}</li>`;
  };
  return `<div class="grants"><b>Tool และภาษาที่ได้</b><ul>${fixed('Tool', fixedT)}${fixed('Vehicle', veh)}${fixed('ภาษา', fixedL)}${tc.map((c) => choice(c, 'Tool', 'pickTools')).join('')}${lc.map((c) => choice(c, 'ภาษา', 'pickLangs')).join('')}</ul></div>`;
}

// Weapon Mastery in one line each, in our own words; the full rule comes from the book data
const MASTERY = {
  Cleave: 'ตีโดนแล้วตีเป้าที่สองซึ่งอยู่ติดกันได้อีก 1 ครั้ง เทิร์นละครั้ง ดาเมจครั้งนี้ไม่บวก Ability Modifier',
  Graze: 'ตีพลาดก็ยังทำดาเมจเท่ากับ Ability Modifier ที่ใช้โจมตี',
  Nick: 'โจมตีเพิ่มด้วยอาวุธ Light ใน Attack Action ได้เลย ไม่ใช้ Bonus Action เทิร์นละครั้ง',
  Push: 'ตีโดนแล้วผลักเป้าขนาด Large หรือเล็กกว่าออกไปได้ถึง 10 ฟุต',
  Sap: 'ตีโดนแล้วเป้าได้ Disadvantage ใน Attack Roll ครั้งถัดไป ก่อนเริ่มเทิร์นหน้าของเรา',
  Slow: 'ตีโดนและทำดาเมจแล้ว Speed ของเป้าลดลง 10 ฟุตจนเริ่มเทิร์นหน้าของเรา',
  Topple: 'ตีโดนแล้วเป้าต้องทอย Constitution Save ถ้าไม่ผ่านจะล้ม (Prone)',
  Vex: 'ตีโดนและทำดาเมจแล้วเราได้ Advantage ใน Attack Roll ครั้งถัดไปกับเป้าเดิม ก่อนจบเทิร์นหน้าของเรา',
};
const masteryShort = (m) => String(m).split('/').map((x) => MASTERY[x]).filter(Boolean).join(' / ');
const masteryRule = (m) => String(m).split('/').map((x) => (db.raw.itemMastery || []).find((y) => y.name === x && y.source === 'XPHB')).filter(Boolean).map((x) => renderEntries(x.entries || [])).join('');

// ---------- 4. levels ----------
function levels(d) {
  const max = RB ? st.rebuild.level : CONFIG.createMaxLevel || 5;
  let h = `<section><h2>Class และ Level</h2><p class="muted">เลือกทีละ Level เหมือนตอนเล่นจริง แต่ละ Level เลือก Class ที่จะได้ Level นั้น (Multiclass ได้) แล้วเลือกตัวเลือกของ Level นั้น ${RB ? `Rebuild ต้องครบ Level ${max} เท่าเดิม เปลี่ยน Class ของแต่ละ Level ได้` : `เริ่มได้ที่ Level 1 หรือ Level ${max}`}</p>`;
  if (!RB) h += `<div class="seg" role="group" aria-label="Level เริ่มต้น"><span>เริ่มที่</span>${[1, max].map((n) => btn(`Level ${n}`, 'setStart', `data-level="${n}" aria-pressed="${st.levels.length === n}"`, st.levels.length === n ? 'on' : '')).join('')}${st.levels.length > 1 && d.levelRows.some((r) => !fold.has(r.index) && levelDone(d, r)) ? btn('ย่อ Level ที่ครบแล้ว', 'foldAll', '', 'plain') : ''}</div>`;
  if (st.levels.length > 1 && st.levels.every((l) => !l.cls)) return h + `<div class="card"><div class="cardhead"><b>Class</b> ${sel('levels.0.cls', db.campaign.classes.map((c) => c.name), '', '— เลือก Class —')} <span class="muted">เว็บใส่ให้ครบทั้ง ${st.levels.length} Level แล้วเปลี่ยนทีละ Level เป็น Multiclass ได้</span></div></div></section>`;
  st.levels.forEach((lv, i) => {
    const row = d.levelRows.find((r) => r.index === i);
    if (row) h += levelCard(d, row);
    else h += `<div class="card"><div class="cardhead"><b>Level ${i + 1}</b> ${sel(`levels.${i}.cls`, db.campaign.classes.map((c) => c.name), lv.cls, '— เลือก Class —')} <span class="warn">เลือก Class ที่จะได้ Level นี้</span></div></div>`;
  });
  if (RB && st.levels.length < max) h += `<div class="addlvl">${btn(`+ เพิ่ม Level ${st.levels.length + 1}`, 'addLevel', '', 'primary')}</div>`;
  if (RB && st.levels.length) h += btn('ลบ Level สุดท้าย', 'removeLevel', '', 'danger');
  return h + wildShapeCard(d) + '</section>';
}

// Finished levels fold into one line. They fold when the step is opened (or by button), never under the player's hands.
let fold = new Set();
const short = (x, n) => (x || []).filter(Boolean).length < n;
function levelDone(d, row) {
  const { lv } = row, n = row.charLevel, slots = [`L${n}`, `FS${n}`];
  if (!row.clsName || d.issues.some((t) => t.startsWith(`Level ${n}:`))) return false;
  if ((d.feats || []).some((f) => slots.includes(f.slot) && d.issues.some((t) => t.startsWith(f.name + ':')))) return false;
  if (R.levelChoices(db, st, d, row).some((c) => (c.type === 'spells' && (short(lv.spells?.cantrips, c.cantrips || 0) || short(lv.spells?.book, c.book || 0))) || (c.type === 'optional' && short(lv.options?.[c.name], c.count)))) return false;
  if (d.grants.some((g) => !g.fixed && g.kind !== 'expanded' && (g.row != null ? g.row === row.index : g.owner === lv.cls && g.level === row.classLevel) && short(g.picked, g.count || 1))) return false;
  return ![...(d.toolChoices || []), ...(d.langChoices || [])].some((x) => x.row === row.index && ['class', 'feature', 'sub'].includes(x.owner) && short(x.picked, x.count));
}
function foldDone(d) { fold = new Set(st.levels.length > 1 ? d.levelRows.filter((r) => levelDone(d, r)).map((r) => r.index) : []); }
function levelPicks(row) {
  const { lv } = row, a = lv.asi || {}, name = (f) => (typeof f === 'string' ? f : f?.name || f?.sheet || '');
  const all = [lv.subclass && (R.campSubclasses(db, lv.cls).find((s) => s.sheet === lv.subclass)?.name || lv.subclass), a.mode === 'feat' ? name(a.feat) : Object.entries(a.ab || {}).filter(([, v]) => +v).map(([k, v]) => `${R.ABIL_SHORT[k]} +${v}`).join(' '), lv.order, name(lv.fightingStyle),
    ...[lv.skills, lv.expertise, lv.bonusSkills, lv.subSkills, lv.mastery, ...Object.values(lv.options || {}), ...Object.values(lv.fc || {}), lv.spells?.cantrips, lv.spells?.book].flatMap((x) => [].concat(x || []))].filter((x) => x && typeof x === 'string');
  return all.length ? all.slice(0, 5).join(', ') + (all.length > 5 ? ` และอีก ${all.length - 5}` : '') : 'ไม่มีอะไรต้องเลือก';
}
function levelCard(d, row) {
  if (fold.has(row.index)) return `<button class="lvrow" data-action="foldLv" data-i="${row.index}" aria-expanded="false"><span class="tick">✓</span><b>Level ${row.charLevel}</b><span>${esc(row.lv.cls)} ${row.classLevel}</span><span class="picks">${esc(levelPicks(row))}</span><span class="edit">เปิดแก้</span></button>`;
  const i = row.index; const lv = row.lv; const cls = row.cls;
  const p = `levels.${i}`;
  const classOpts = db.campaign.classes.map((c) => c.name);
  let h = `<div class="card"><div class="cardhead"><b>Level ${row.charLevel}</b> ${sel(`${p}.cls`, classOpts, lv.cls, '— Class —')} <span class="muted">${esc(lv.cls)} Level ${row.classLevel}</span>${st.levels.length > 1 && levelDone(d, row) ? btn('✓ ครบแล้ว ย่อ', 'foldLv', `data-i="${i}"`, 'plain') : ''}</div>`;
  if (i > 0 && !d.levelRows.slice(0, i).some((r) => r.clsName === lv.cls)) {
    const abBefore = R.abilitiesBefore(db, st, d, row.charLevel);
    const ok = d.classOrder.slice(0, d.classOrder.indexOf(lv.cls) + 1).every((c) => R.meetsPrimary(R.getClass(db, c), abBefore));
    h += `<p class="${ok ? 'ok' : 'warn'}">Multiclass: ต้องมี ${esc(R.primaryText(cls))} อย่างน้อย 13 ทั้ง Class เดิมและ Class ใหม่ (นับค่าก่อนถึง Level นี้) ${ok ? '✔' : '✘'}</p>`;
  }
  // features
  const feats = R.classFeaturesAt(db, cls, row.classLevel).filter((f) => !f.gainSubclass || f.data);
  const sc = lv.subclass ? R.getSubclass(db, lv.cls, lv.subclass) : d.subclasses[lv.cls];
  const scFeats = sc ? R.subclassFeaturesAt(db, sc, row.classLevel) : [];
  h += '<div class="features">' + feats.map((f) => details(`${esc(f.ref.split('|')[0])}${star(f.ref.split('|')[0])}`, renderEntries(f.data?.entries))).join('')
    + scFeats.map((f) => details(`${esc(f.ref.split('|')[0])} <span class="muted">(${esc(sc._camp.name)})</span>`, renderEntries(f.data?.entries))).join('') + '</div>';
  // choices
  for (const c of R.levelChoices(db, st, d, row)) h += choiceUI(d, row, c, p);
  // subclass spell grants at this class level; spells from a picked option (Pact of the Tome...) in the card where it was picked
  h += grantsUI(d, (g) => (g.row != null ? g.row === row.index : g.owner === lv.cls && g.level === row.classLevel && g.owner !== 'Feat' && g.owner !== 'Species'));
  h += profUI(d, (x) => x.row === row.index && ['class', 'feature', 'sub'].includes(x.owner));
  const sg = R.subclassGrants(db, lv.cls, lv.subclass);
  if (sg) {
    const sp = d.subclassProfs.find((x) => x.row === i);
    if (sp) h += `<p class="muted">${esc(lv.subclass)} ได้ proficiency: ${esc(sp.items.join(', '))}</p>`;
    if (sg.notes) h += `<p class="muted">หมายเหตุ ${esc(lv.subclass)}: ${esc(sg.notes)}</p>`;
  }
  return h + '</div>';
}

function choiceUI(d, row, c, p) {
  const lv = row.lv;
  switch (c.type) {
    case 'skills': return skillPicker(`${p}.skills`, c.count, c.from?.map(R.skillName), `Skill จาก ${lv.cls}`);
    case 'featureChoice': {
      const def = c.def; const cur = lv.fc?.[def.id] || [];
      // a pick made for the same feature at an earlier level (Kensei Weapons) is not offered again
      const stem = def.id.replace(/\d+$/, '');
      const earlier = def.line ? d.levelRows.filter((r) => r.index < row.index && r.clsName === row.clsName).flatMap((r) => Object.entries(r.lv.fc || {}).filter(([k]) => k !== def.id && k.replace(/\d+$/, '') === stem).flatMap(([, v]) => v || [])) : [];
      const opts = choiceOptions(def, d, db).map((o) => o.filter((x) => !earlier.includes(x) || cur.includes(x)));
      return `<div class="pick"><b>${esc(def.feature)}</b>${star(def.feature)} ${opts.map((o, k) => `${def.labels ? esc(def.labels[k]) + ' ' : ''}${sel(`${p}.fc.${def.id}.${k}`, o, cur[k], def.optional ? `— ใช้ ${def.replaces} (PHB'24) —` : o.length ? '— เลือก —' : (def.book ? 'ยังไม่มี Spell Level นี้ในตำรา' : '— เลือก —'))}`).join(' ')}${def.note ? ` <span class="muted">${esc(def.note)}</span>` : ''}</div>`;
    }
    case 'order': return `<div class="pick"><b>${c.name}</b> ${sel(`${p}.order`, c.options, lv.order)} <span class="muted">${c.cantripBonus} ได้ Cantrip เพิ่ม 1</span></div>`;
    case 'expertise': {
      const prof = Object.keys(d.skills).filter((s) => !c.from || c.from.includes(s));
      return skillPicker(`${p}.expertise`, c.count, prof, 'Expertise (ต้องเป็น Skill ที่มี proficiency)');
    }
    case 'subclass': {
      const subs = R.campSubclasses(db, lv.cls);
      const cur = subs.find((s) => s.sheet === lv.subclass);
      return `<div class="pick"><b>Subclass</b> ${btn(cur ? 'เปลี่ยน Subclass' : 'เลือก Subclass', 'pickSubclass', `data-i="${row.index}"`)} ${cur ? `<b>${esc(cur.name)}</b> ${book(cur.source)} ${cur.warn ? '<span class="warn">⚠️ DM ตรวจละเอียดเป็นพิเศษ</span>' : ''}` : ''}</div>`;
    }
    case 'asi': {
      const a = lv.asi || {};
      if (c.boon) {
        // Level 19 Epic Boon: a feat only (Epic Boon feats first; any other feat the character qualifies for also works)
        let h = '<div class="pick"><b>Epic Boon</b> <span class="muted">เลือก Epic Boon หรือ Feat อื่นที่ผ่านเงื่อนไข</span>';
        if (a.mode !== 'feat') h += ` <label class="radio"><input type="radio" name="asi${row.index}" data-path="${p}.asi.mode" value="feat"> เลือก Feat</label>`;
        else h += featChooser(`${p}.asi.feat`, a.feat, ['epicBoons', 'generalFeats', 'originFeats'], 'Epic Boon / Feat', `L${row.charLevel}`);
        return h + '</div>';
      }
      let h = `<div class="pick"><b>Ability Score Improvement</b> <label class="radio"><input type="radio" name="asi${row.index}" data-path="${p}.asi.mode" value="asi" ${a.mode === 'asi' ? 'checked' : ''}> เพิ่ม Ability Score</label><label class="radio"><input type="radio" name="asi${row.index}" data-path="${p}.asi.mode" value="feat" ${a.mode === 'feat' ? 'checked' : ''}> รับ Feat</label>`;
      if (a.mode === 'asi') {
        h += '<div class="row">' + R.ABIL.map((k) => `<label>${R.ABIL_SHORT[k]} ${sel(`${p}.asi.ab.${k}`, ['1', '2'], a.ab?.[k], '0')}</label>`).join('') + '</div><p class="muted">รวมได้ +2 (ค่าเดียว +2 หรือสองค่า +1)</p>';
      }
      if (a.mode === 'feat') h += featChooser(`${p}.asi.feat`, a.feat, ['generalFeats', 'originFeats', 'feats2014'], 'Feat', `L${row.charLevel}`);
      return h + '</div>';
    }
    case 'fightingStyle': {
      const slot = `FS${row.charLevel}`;
      const fsCur = lv.fightingStyle;
      let h = `<div class="pick"><b>Fighting Style</b> ${btn(fsCur ? 'เปลี่ยน' : 'เลือก', 'pickFeat', `data-path="${p}.fightingStyle" data-lists="fightingStyles" data-slot="${slot}" data-cls="${esc(lv.cls)}"`)} ${fsCur ? `<b>${esc(fsCur.name)}</b>` : ''}`;
      if (fsCur) {
        const ok = R.fsAllowed(R.getFeat(db, fsCur), lv.cls);
        if (!ok.ok) h += ` <span class="warn">✘ ${esc(ok.why)}</span>`;
        h += featSubChoices({ ...fsCur, choices: lv.fsChoices || {} }, `${p}.fsChoices`, d, slot);
      }
      return h + '</div>';
    }
    case 'optional': {
      const cur = lv.options?.[c.name] || [];
      const optFeats = d.optFeatSlots.filter((o) => o.row === row.index && cur.includes(o.sheet))
        .map((o) => featChooser(`optFeats.${o.sheet}.feat`, st.optFeats?.[o.sheet]?.feat, o.lists, `Feat จาก ${esc(o.name)}`, o.slot)).join('');
      return `<div class="pick"><b>${esc(c.name)}</b> เลือกเพิ่ม ${c.count} <span class="muted">${cur.length}/${c.count}</span> ${btn('เลือก', 'pickOptional', `data-i="${row.index}" data-name="${esc(c.name)}" data-count="${c.count}" data-ft="${esc((c.featureType || []).join(','))}" data-pt="${esc(c.planType || '')}"`)}<div>${cur.map((x) => `<span class="chip">${esc(x)}</span>`).join(' ')}</div>${optFeats}</div>`;
    }
    case 'mastery': {
      const cur = lv.mastery || [];
      const mOf = (n) => d.mastery.options.find((w) => w.name === n)?.mastery || '?';
      return `<div class="pick"><b>Weapon Mastery</b> เลือกอาวุธเพิ่ม ${c.count} <span class="muted">${cur.length}/${c.count} · รวมทั้งตัวละคร ${d.mastery.chosen.length}/${d.mastery.count}</span> ${btn('เลือก', 'pickMastery', `data-i="${row.index}" data-count="${c.count}"`)}<div>${cur.map((n) => `<span class="chip">${esc(n)} (${esc(mOf(n))})</span>`).join(' ')}</div>${[...new Set(cur.map(mOf))].filter(masteryShort).map((m) => `<div class="mast"><b>${esc(m)}</b> ${esc(masteryShort(m))}</div>`).join('')}<p class="muted">เลือกได้เฉพาะอาวุธที่ถนัด เปลี่ยนได้ 1 อย่างทุก Long Rest</p></div>`;
    }
    case 'bonusSkills': return skillPicker(`${p}.bonusSkills`, c.count, c.from, `${esc(c.feature)}: Skill เพิ่มจากรายชื่อ ${esc(lv.cls)}`);
    case 'subSkills': return skillPicker(`${p}.subSkills`, c.count, c.from, `Skill จาก Subclass ${esc(c.sub)}${c.expertise ? ' (ได้ Expertise ด้วย)' : ''}${c.orLanguage ? ` (เลือกภาษาแทนได้ รวม ${c.total} อย่าง)` : ''}`);
    case 'subDupSkills': return skillPicker(`${p}.subDupSkills`, c.count, c.from, `Skill แทนตัวที่มีอยู่แล้ว (Subclass ${esc(c.sub)})`);
    case 'subExpertise': return skillPicker(`${p}.subExpertise`, c.count, (c.from || Object.keys(d.skills)).filter((s) => d.skills[s]), `Expertise จาก Subclass ${esc(c.sub)}`);
    case 'spells': {
      const s = lv.spells || {};
      const ci = d.spellcasting.find((x) => x.cls === lv.cls);
      let h = `<div class="pick"><b>Spell ที่ได้ใน Level นี้</b> <span class="muted">(รายชื่อ ${esc(c.listClass)}, Spell Level สูงสุด ${c.maxLevel})</span><ul>`;
      if (c.cantrips) h += `<li>Cantrip เพิ่ม ${c.cantrips}: ${(s.cantrips || []).map(esc).join(', ') || '<i>ยังไม่เลือก</i>'} ${btn('เลือก', 'pickSpells', `data-i="${row.index}" data-kind="cantrips" data-count="${c.cantrips}" data-list="${esc(c.listClass)}" data-max="0"`)}</li>`;
      if (c.book) h += `<li>เขียนลงตำราเวทเพิ่ม ${c.book}: ${(s.book || []).map(esc).join(', ') || '<i>ยังไม่เลือก</i>'} ${btn('เลือก', 'pickSpells', `data-i="${row.index}" data-kind="book" data-count="${c.book}" data-list="${esc(c.listClass)}" data-max="${c.maxLevel}"`)}</li>`;
      return h + '</ul><p class="muted">Spell ที่เตรียมไว้เลือกทีเดียวในแท็บ "เตรียม Spell" หลังเลือก Level ครบ</p></div>';
    }
    default: return '';
  }
}

// ---------- prepared spells (last step) ----------
function prepare(d) {
  let h = '<section><h2>เตรียม Spell</h2><p class="muted">เลือก Spell ที่เตรียมไว้ของทุก Class ทีเดียวตรงนี้ หลังเลือก Level ครบแล้ว Wizard เตรียมได้จาก Spell ในตำราเวท Class อื่นเลือกจากรายชื่อ Spell ของ Class ได้เลย Spell ที่ได้แบบ "เตรียมไว้เสมอ" จาก Subclass ไม่นับรวม</p>';
  const casters = d.spellcasting.filter((s) => s.preparedMax);
  if (!casters.length) return h + '<p>ตัวละครนี้ยังไม่มี Class ที่เตรียม Spell ได้</p></section>';
  for (const s of casters) {
    const always = d.grants.filter((g) => g.owner === s.cls && g.kind === 'prepared').flatMap((g) => g.picked || []);
    const byLv = {};
    for (const n of s.chosen.prepared) { const sp = db.spellByName.get(norm(n)); (byLv[sp?.level ?? '?'] = byLv[sp?.level ?? '?'] || []).push(n); }
    const perLv = Array.from({ length: s.maxLevel }, (_, i) => `Level ${i + 1}: ${(byLv[i + 1] || []).length} ตัว`).join(' · ');
    const noTop = s.maxLevel > 1 && !(byLv[s.maxLevel] || []).length;
    h += `<div class="card"><div class="cardhead"><b>${esc(s.cls)} ${s.level}</b> <span class="muted">เตรียมได้ ${s.preparedMax} · เตรียมได้ถึง Spell Level ${s.maxLevel}${s.bookMax ? ' · เลือกจากตำราเวท' : ''}</span> <span class="${s.chosen.prepared.length === s.preparedMax ? 'ok' : 'warn'}">${s.chosen.prepared.length}/${s.preparedMax}</span></div>
      <p>ตอนนี้เลือก ${perLv}${noTop ? ` <span class="warn">· ยังไม่มี Spell Level ${s.maxLevel} (เลือกได้ แต่ไม่บังคับ)</span>` : ''}</p>
      ${btn('เลือก Spell ที่เตรียม', 'pickPrepared', `data-cls="${esc(s.cls)}"`, 'primary')}
      ${Object.keys(byLv).sort().map((l) => `<p><b>Level ${l}:</b> ${byLv[l].map((n) => `<span class="chip">${esc(n)}${star(n)} <button class="xbtn" data-action="unprep" data-cls="${esc(s.cls)}" data-n="${esc(n)}" title="เอาออก">✕</button></span>`).join(' ')}</p>`).join('')}
      ${always.length ? `<p class="muted">เตรียมไว้เสมอ (ไม่นับ): ${always.map(esc).join(', ')}</p>` : ''}</div>`;
  }
  return h + '</section>';
}

// ---------- character details ----------
const ALIGN = ['Lawful Good', 'Lawful Neutral', 'Lawful Evil', 'Neutral Good', 'True Neutral', 'Neutral Evil', 'Chaotic Good', 'Chaotic Neutral', 'Chaotic Evil'];
function detailsPanel() {
  const D = st.details || {};
  const ta = (k, label) => {
    const box = BOXES[k]; const ln = wrapLines(D[k], box);
    return `<div class="boxed"><label class="block">${label} <span class="${ln.length > box.lines ? 'warn' : 'muted'}" id="cnt-${k}">บรรทัด ${ln.length}/${box.lines}${ln.length > box.lines ? ' (เกิน ส่วนที่เกินจะไม่ลง Sheet)' : ''}</span>
      <textarea data-path="details.${k}" data-box="${k}" rows="${Math.min(box.lines + 1, 8)}">${esc(D[k] || '')}</textarea></label>
      <div class="sheetbox" style="width:${box.px * 1.6}px" id="pv-${k}" title="ตัวอย่างตามขนาดกล่องใน Sheet">${previewLines(ln, box)}</div></div>`;
  };
  const inp = (k, label) => `<label>${label} <input data-path="details.${k}" maxlength="100" value="${esc(D[k] || '')}"></label>`;
  return `<section><h2>บุคลิก</h2>
    <label>Alignment ${sel('details.alignment', ALIGN, D.alignment)}</label>
    <p class="muted">กล่องข้อความล็อกขนาดตามกล่องใน Sheet ข้อความจะตัดบรรทัดให้อัตโนมัติ (ดูตัวอย่างใต้กล่อง) พิมพ์เกินจำนวนบรรทัดของ Sheet ไม่ได้ กด Enter เพื่อขึ้นบรรทัดใหม่เองได้</p>
    ${ta('traits', 'Personality Traits')}${ta('ideals', 'Ideals')}${ta('bonds', 'Bonds')}${ta('flaws', 'Flaws')}
    ${ta('backstory', 'Character Backstory')}</section>
    <section><h2>รูปลักษณ์</h2><div class="row">${inp('age', 'Age')}${inp('height', 'Height')}${inp('weight', 'Weight')}${inp('size', 'Size')}${inp('gender', 'Gender')}${inp('eyes', 'Eyes')}${inp('hair', 'Hair')}${inp('skin', 'Skin')}</div>
    <p class="muted">บรรยายรูปลักษณ์ได้อิสระ แต่ไม่ได้ให้ความสามารถใหม่ (ดูหัวข้อกฎกับการบรรยายใน R01)</p>
    <label class="block">ลิงก์ภาพตัวละคร <span class="muted">(251×335 ขึ้นไป ต้องเป็นลิงก์ไฟล์ภาพตรง เช่น .png .jpg ใช้ทั้งใน Sheet และการ์ดของ Tally ที่หัวโพสต์ แนะนำ Imgur/ImgBB)</span><input class="wide" data-path="details.appearanceUrl" value="${esc(D.appearanceUrl || '')}"></label>
    ${picBox(D.appearanceUrl)}
    <label class="block">ลิงก์ภาพสัญลักษณ์ <span class="muted">(188×188 ขึ้นไป ไม่ใส่ก็ได้)</span><input class="wide" data-path="details.symbolUrl" value="${esc(D.symbolUrl || '')}"></label>
    ${picBox(D.symbolUrl)}</section>`;
}
// the picture behind a pasted link, or why the sheet cannot use it
function picBox(url) {
  if (!url) return '';
  const bad = picProblem(url);
  if (bad) return `<p class="warn" role="alert">${bad} ภาพนี้จะไม่ลง Sheet</p>`;
  return `<img class="preview" src="${esc(url)}" alt=""><p class="warn" role="alert" hidden>เปิดภาพจากลิงก์นี้ไม่ได้ ตรวจว่าเป็นลิงก์ของไฟล์ภาพ ไม่ใช่ลิงก์หน้าเว็บที่มีภาพ</p>`;
}

function previewLines(ln, box) {
  return Array.from({ length: box.lines }, (_, i) => `<div class="sl">${esc(ln[i] || '')}</div>`).join('');
}

// ---------- 5. equipment ----------
// starting equipment, money and the Level 5 magic item (equip.js; also used by the tests)
const computeEquipment = (d) => equipFor(db, st, d);
// AC with the armor and shield the sheet will have equipped (AC45–AC56), Defense and Medium Armor Master;
// the best of that and the unarmored options (Unarmored Defense, natural armor)
// the name of the worn armor whose Strength requirement the character does not meet (Speed −10, as the sheet works it out)
const armorSlow = (d) => { const a = wornAc(d).armor; return a?.need > d.ab.str.total ? a.name : ''; };
const speedOf = (d) => (armorSlow(d) ? String(d.speed).replace(/\d+/, (x) => Math.max(0, x - 10)) : String(d.speed));
function wornAc(d) {
  let names = [];
  try { const v = sheetPayloadNow().cells['v2.1'] || {}; for (let i = 45; i <= 56; i++) if (v['AC' + i]) names.push(String(v['AC' + i])); } catch { names = []; }
  const find = (n) => { for (const k of [n, n + ' Armor', n.replace(/ \+\d$/, '')]) { const l = db.itemsByName?.get(norm(k)); if (l?.length) return l[0]; } return null; };
  const t = (it) => String(it?.type || '').split('|')[0];
  const plus = (n, it) => +((n.match(/\+(\d)$/) || [])[1] || String(it?.bonusAc || '').replace('+', '') || 0);
  const featNames = (d.feats || []).map((f) => String(f.name || '').toLowerCase());
  const dex = d.ab.dex.mod; const mam = featNames.includes('medium armor master');
  let body = null; let shield = 0; const parts = [];
  for (const n of names) {
    const it = find(n); const ty = t(it);
    if (ty === 'S') { const s = 2 + plus(n, it); if (s > shield) shield = s; continue; }
    if (!['LA', 'MA', 'HA'].includes(ty) || !it.ac) continue;
    const ac = it.ac + plus(n, it) + (ty === 'LA' ? dex : ty === 'MA' ? Math.min(dex, mam ? 3 : 2) : 0);
    if (!body || ac > body.ac) body = { ac, name: n, heavy: ty === 'HA', need: +it.strength || 0, kind: { LA: 'light', MA: 'medium', HA: 'heavy' }[ty] };
  }
  const def = (d.feats || []).some((f) => /^defense$/i.test(String(f.name || ''))) ? 1 : 0;
  return { ...R.wornAC(d, { armor: body, shield, armorBonus: def }), armor: body, shield };
}
const sheetPayloadNow = () => { const d = R.derive(db, st); return build21Payload(db, st, d, computeEquipment(d)); };
function equipment(d) {
  const e = computeEquipment(d);
  const optUI = (opts, path, cur, prefix, title) => {
    if (!opts) return `<p class="muted">${title}: ไม่มีข้อมูล</p>`;
    return `<h4>${title}</h4>` + Object.entries(opts).map(([k, lines]) => `<label class="radio block"><input type="radio" name="${path}" data-path="${path}" value="${k}" ${(cur || 'A') === k ? 'checked' : ''}> <b>(${k})</b> ${lines.map((l, j) => {
      if (l.kind === 'gold') return money(l.cp).text;
      if (l.kind === 'type') return (cur || 'A') === k ? `${esc(l.label)} ${sel(`equipment.picks.${prefix}${j}`, itemsOfType(db, l.type).map((it) => it.name), st.equipment.picks[`${prefix}${j}`], '— เลือก —', `aria-label="${esc(l.label)}"`)}` : esc(l.label);
      return `${l.qty > 1 ? l.qty + ' ' : ''}${esc(l.name)}${star(l.name)}`;
    }).join(', ')}</label>`).join('');
  };
  const lv5 = d.level >= 5;
  const mi = st.magicItem || {};
  const cur = LEVEL5_ITEMS.find((x) => x.name === mi.name);
  const magicUI = `<h3>Level 5: Magic Item และของที่ได้เพิ่ม</h3>
    ${lv5 ? `<label class="radio block"><input type="checkbox" data-path="start5" ${st.start5 ? 'checked' : ''}> รับ ${START5.gp} GP และ ${START5.dt} DT ของการเริ่มที่ Level 5</label>` : ''}
    ${lv5 ? `<label>Magic Item 1 ชิ้น (ตามกฎ R01) ${sel('magicItem.name', LEVEL5_ITEMS.map((x) => [x.name, `${x.name} · เหมาะกับ ${x.suits}`]), mi.name)}</label>
      ${cur?.weapon ? `<label>อาวุธที่เป็น +1 ${sel('magicItem.weapon', PLUS1_WEAPONS, mi.weapon)}</label>` : ''}
      ${cur?.r08 ? '<p class="muted">ในแคมเปญนี้ Wraps of Unarmed Power ใช้กับ natural weapon ได้ (R08)</p>' : ''}
      <p class="muted">ตัวละครที่เริ่ม Level 1 ก็ได้เลือก Magic Item 1 ชิ้นเมื่อขึ้นถึง Level 5 ส่วน 500 GP และ 40 DT ได้เฉพาะตัวที่สร้างเริ่มที่ Level 5</p>`
    : '<p class="muted">เลือก Magic Item ได้เมื่อตัวละครถึง Level 5</p>'}`;
  return `<section><h2>อุปกรณ์เริ่มต้น</h2>
    ${optUI(e.cOpts, 'equipment.classOpt', st.equipment.classOpt, 'c', `จาก Class (${esc(d.classOrder[0] || '-')})`)}
    ${optUI(e.bOpts, 'background.equip', st.background.equip, 'b', `จาก Background (${esc(st.background.sheet || '-')})`)}
    ${e.nonCore.length ? `<p class="warn">ชุดของ Background มีของจากหนังสือเล่มอื่น (${e.nonCore.map((l) => esc(l.name)).join(', ')}) ตามกฎ C05 ต้องรับ 50 GP แทนชุดนี้ ยกเว้นของจุกจิกที่ไม่มีผลทางกฎ</p>` : ''}
    ${e.notes.length ? `<p class="warn">${e.notes.map(esc).join('<br>')}</p>` : ''}
    <h4>รวม</h4><ul>${e.items.map((i) => `<li>${i.qty > 1 ? i.qty + ' × ' : ''}${esc(i.name)}</li>`).join('')}</ul><p><b>เงิน: ${e.money.text}</b></p>
    <p class="muted">ปืนต้องซื้อหรือสร้างเองตามกฎ R04 ซื้อได้ที่แท็บร้านค้า</p>${magicUI}</section>`;
}

// ---------- 6. export ----------
function exportPanel(d) {
  if (RB) {
    const short = st.rebuild.level - st.levels.length;
    return `<section class="export"><h2>ตรวจและส่ง Rebuild</h2>${d.issues.length || short ? `<p class="warn">${short ? `ยังมีไม่ครบ Level ${st.rebuild.level} ขาดอีก ${short} Level<br>` : ''}${d.issues.length ? `ยังเลือกไม่ครบหรือไม่ตรงกฎ ${d.issues.length} ข้อ (ดูกล่องด้านข้าง) DM จะขอให้แก้` : ''}</p>` : '<p class="ok">✔ เลือกครบแล้ว</p>'}
      ${d.warnings.length ? `<p class="warn">มี ${d.warnings.length} ข้อที่ DM ต้องตรวจ (ดูกล่องด้านข้าง ไม่บังคับแก้)</p>` : ''}
      <p>ขั้นต่อไปอยู่ใน Halcyon Desk: เทียบก่อนกับหลัง เลือกของที่ต้องคืน แล้วส่งให้ DM ตรวจ Sheet ยังไม่เปลี่ยนจนกว่า DM จะกดผ่าน</p>
      <p><a class="btnlink primary" href="${esc(rbBack())}">ไปส่งคำขอใน Halcyon Desk →</a></p><p class="muted">ที่เลือกไว้บันทึกในเบราว์เซอร์นี้แล้ว กลับมาแก้ต่อได้</p></section>`;
  }
  const e = computeEquipment(d);
  const payload = build21Payload(db, st, d, e);
  return `<section class="export"><h2>ส่งออกไป Google Sheet ของแคมเปญ</h2>
    ${d.issues.length ? `<p class="warn">ยังมี ${d.issues.length} ข้อที่เลือกไม่ครบ (ดูกล่องด้านข้าง) ส่งออกได้แต่ DM จะขอให้แก้</p>` : '<p class="ok">✔ เลือกครบแล้ว</p>'}
    ${d.warnings.length ? `<p class="warn">มี ${d.warnings.length} ข้อที่ DM ต้องตรวจ (ดูกล่องด้านข้าง ไม่บังคับแก้)</p>` : ''}
    ${shopState(db, st, e).short ? '<p class="warn">ร้านค้า: เงินไม่พอกับของที่ซื้อ แก้ที่แท็บร้านค้าก่อน (Sheet จะลงเงินเป็น 0)</p>' : ''}
    ${payload.overflow?.length ? `<p class="warn">${overflowText(payload.overflow).map(esc).join('<br>')}</p>` : ''}
    ${payload.issues21?.length ? `<p class="warn">${payload.issues21.map(esc).join('<br>')}</p>` : ''}
    ${sheetForms()}
    <h3>สรุปสำหรับแนบ Ticket</h3>
    <textarea id="summary" aria-label="สรุปสำหรับแนบ Ticket" readonly rows="14">${esc(summaryText(db, st, d, e, wornAc(d).ac, speedOf(d)))}</textarea>
    ${summaryText(db, st, d, e, wornAc(d).ac, speedOf(d)).length > 2000 ? '<p class="muted">สรุปยาวเกิน 2,000 ตัวอักษร Discord จะส่งเป็นไฟล์แนบให้ ถ้าไม่มี Nitro แบ่งส่งเป็นสองข้อความได้</p>' : ''}
    ${btn('📋 คัดลอกสรุป', 'copySummary')}
    <h3>💾 ไฟล์ตัวละคร (.json)</h3>
    <p class="muted">ใช้เปิดตัวละครกลับมาในเว็บนี้ หรือนำเข้า Sheet เองถ้า Tally ใช้ไม่ได้ (เช่น ย้ายเครื่อง หรือเก็บไว้กันหาย) ตัวละครที่ทำค้างเก็บในเบราว์เซอร์นี้อัตโนมัติอยู่แล้ว</p>
    ${btn('💾 ดาวน์โหลดไฟล์ตัวละคร (.json)', 'download')} <label class="filebtn">📂 เปิดไฟล์ตัวละคร<input type="file" accept=".json" data-action="upload"></label>
    ${btn('+ สร้างอีกตัว', 'home')}</section>`;
}

// Onto the sheet: Tally fills the player's copy, or the player imports the file through the sheet's own menu
function sheetForms() {
  return `${CONFIG.tallyApi ? T.cardHtml(st.tallyUrl, st.name, CONFIG.links?.sheet21Copy) : ''}<details class="card"${CONFIG.tallyApi ? '' : ' open'}><summary>วิธีสำรอง: นำเข้าไฟล์ .json เอง</summary>
    <ol class="howto"><li><a class="btnlink" href="${esc(CONFIG.links?.sheet21Copy || '#')}" target="_blank">📄 ทำสำเนา Halcyon Chronicle GSheet 2.1</a> <span class="muted">(ได้ Sheet เปล่าเป็นของตัวเอง)</span></li>
    <li>${btn('💾 ดาวน์โหลดไฟล์ตัวละคร (.json)', 'download')}</li>
    <li>ใน Sheet ที่ทำสำเนา กดเมนู <b>Halcyon → นำเข้าไฟล์ตัวละคร (.json)</b> แล้วเลือกไฟล์ <span class="muted">(ครั้งแรก Google จะขออนุญาตให้สคริปต์แก้ Sheet ไฟล์นี้)</span></li>
    <li>ถ้ารูปตกแต่งใน Sheet ขึ้นเป็น <b>#REF!</b> เปิด Sheet ในคอมพิวเตอร์แล้วกด <b>Allow access</b> ที่แถบด้านบน 1 ครั้ง <span class="muted">(ไม่มีผลกับตัวเลข)</span></li>
    <li>ตั้งแชร์ Sheet เป็น <b>Anyone with the link (Viewer)</b> แล้วคัดลอกลิงก์ Sheet</li>
    <li>ส่งลิงก์ Sheet พร้อมสรุป Ticket ด้านล่างให้ DM</li></ol>
    <p class="muted">ตัวเลข (โบนัส, AC, HP, Spell Slot) Sheet คำนวณเองจากข้อมูลที่กรอก ถ้าไม่ตรงกับเว็บ แจ้ง DM</p></details>`;
}

async function tallyFill(link, again) {
  const t = T.tally; if (t.busy) return;
  st.tallyUrl = link; save(); t.err = ''; t.busy = true; render();
  try { const d = R.derive(db, st); t.done = await T.fill(link, build21Payload(db, st, d, computeEquipment(d)), again); }
  catch (e) {
    if (e.code === 'ask_again') {
      t.busy = false; render();
      if (confirm('Sheet นี้ Tally เคยกรอกให้คุณแล้ว กรอกใหม่ด้วยข้อมูลล่าสุดในเว็บ?\n\nช่องที่เว็บกรอกไว้จะถูกเขียนทับ รวมถึงที่คุณแก้เองในช่องเหล่านั้น ช่องอื่นไม่เปลี่ยน')) return tallyFill(link, true);
      return;
    }
    t.err = e.message; t.done = null; if (!e.code) console.error(e);
  } finally { t.busy = false; }
  showWho(); render();
}

// ---------- shop (R04) ----------
function shopPanel(d) {
  const e = computeEquipment(d);
  const S = shopState(db, st, e);
  const log = st.shop?.log || [];
  let h = `<section><h2>ร้านค้า</h2>
    <p>เงินตอนนี้: <b class="${S.short ? 'warn' : ''}">${S.short ? 'ติดลบ ' + priceText(-S.cp) : S.money.text}</b> <span class="muted">เริ่มจากอุปกรณ์และเงินเริ่มต้น (${priceText(S.base.cp)})</span></p>
    <p class="muted">ราคาตามกฎ <a href="${CONFIG.links.r04 || '#'}" target="_blank">R04</a>: อุปกรณ์ใน Player's Handbook (2024) ราคาตามหนังสือ, ปืนตามตาราง Novia, Potion ตาม Rarity, Spell Scroll ถึง Level 5 (บวกค่า Material ที่มีราคา), Trade Good ตาม Dungeon Master's Guide (2024) / ขายอุปกรณ์ทั่วไปได้ครึ่งราคา ขาย Trade Bar, Trade Good, อัญมณี และงานศิลปะได้เต็มราคา / Magic Item ถาวรซื้อขายกับร้านไม่ได้</p>
    ${isCrafter(d) ? '<p class="note">Feat <b>Crafter</b>: ของที่ไม่ใช่ Magic Item ลด 20% ให้แล้วอัตโนมัติ (Potion, Spell Scroll, บริการร่าย Spell และของที่ขายคืนได้เต็มราคา เช่น Trade Good ไม่ลด) ช่องพิมพ์ของเองให้ใส่ราคาเต็ม</p>' : ''}
    ${S.short ? '<p class="warn">เงินไม่พอ: เอาของออกจากรายการ หรือขายของก่อน</p>' : ''}
    ${btn('🛒 ซื้อของ', 'shopBuy', '', 'primary')}
    <h3>พิมพ์ของเอง</h3><p class="muted">สำหรับของที่ร้านไม่มีในรายการ เช่น Diamond 300 GP สำหรับร่าย Spell ใช้ราคาตามหนังสือหรือราคาที่ DM บอก</p>
    <div class="row"><label>ชื่อของ <input type="text" id="ownName" maxlength="60" placeholder="เช่น Diamond"></label><label>ราคาต่อชิ้น <input type="number" id="ownPrice" min="0" step="any"></label><label>หน่วย <select id="ownUnit"><option value="100">GP</option><option value="10">SP</option><option value="1">CP</option></select></label><label>จำนวน <input type="number" id="ownQty" min="1" value="1"></label><label>น้ำหนัก (lb.) <input type="number" id="ownW" min="0" step="any"></label>${btn('เพิ่ม', 'shopOwn')}</div><p class="warn" id="ownErr" role="alert"></p></section>`;
  // what was bought / sold this time
  h += `<section><h3>รายการซื้อขายรอบนี้</h3>${log.length ? `<table class="tbl"><tr><th></th><th>ของ</th><th>จำนวน</th><th>ราคา</th><th></th></tr>${log.map((x, i) => `<tr><td>${x.act === 'buy' ? 'ซื้อ' : 'ขาย'}</td><td>${esc(x.name)}${x.sub ? ` <span class="muted">${esc(x.sub)}</span>` : ''}</td>
      <td>${x.service ? 1 : `${btn('−', 'shopQty', `data-i="${i}" data-d="-1"`)} ${x.qty} ${btn('+', 'shopQty', `data-i="${i}" data-d="1"`)}`}</td><td>${x.act === 'buy' ? '−' : '+'}${priceText(lineCp(x))}${x.full ? ` <s class="muted">${priceText(lineCp({ ...x, cp: x.full }))}</s>` : ''}</td><td>${btn('✕', 'shopDel', `data-i="${i}"`)}</td></tr>`).join('')}</table>` : '<p class="muted">ยังไม่มี</p>'}</section>`;
  // selling
  const owned = S.items.filter((x) => !x.magic && !x.custom).map((x) => ({ ...x, half: sellPrice(db, x.name, x.src, x.cost) })).filter((x) => x.half);
  h += `<section><h3>ขายของ</h3>${owned.length ? `<table class="tbl small">${owned.map((x) => `<tr><td>${esc(x.name)}${x.qty > 1 ? ` ×${x.qty}` : ''}</td><td>${priceText(x.half)} / ชิ้น${sellsFull(db, x.name, x.src) ? ' (เต็มราคา)' : ''}</td><td>${btn('ขาย 1', 'shopSell', `data-n="${esc(x.name)}" data-src="${esc(x.src || '')}" data-cost="${esc(x.cost ?? '')}"`)}</td></tr>`).join('')}</table>` : '<p class="muted">ไม่มีอุปกรณ์ทั่วไปที่ขายได้</p>'}
    <p class="muted">ของที่ไม่มีราคาในหนังสือ ของที่ Pack แตกเป็นชิ้น และ Magic Item ไม่อยู่ในรายการนี้</p></section>`;
  // summary for the thread
  const text = shopSummary(st, S);
  if (text) {
    h += `<section><h3>สรุปการซื้อขาย (แนบใน Ticket ได้)</h3><textarea id="shopsum" readonly rows="${Math.min(12, log.length + 3)}">${esc(text)}</textarea>${btn('📋 คัดลอก', 'copyShop')}`;
    h += `<p class="muted">ของและเงินหลังซื้อขายจะลง Sheet ตอนให้ Tally กรอก Sheet หรือนำเข้าไฟล์</p></section>`;
  }
  return h;
}

// ---------- picker modal ----------
// items: {id, label, labelHtml?, sub?, group?, f?: {Facet: value|[values]}, disabled?}
const VIEW = 'halcyon-picker-view';
const viewMode = (v) => { try { if (v) localStorage.setItem(VIEW, v); return localStorage.getItem(VIEW) || 'cards'; } catch { return v || 'cards'; } };
function openPicker({ title, items, multi = false, max = 1, selected = [], onDone, detail, cards = null }) {
  const m = $('#modal'), opener = spotOf(document.activeElement);
  let grid = !!cards && viewMode() !== 'list'; // cards or a plain list: the player's choice, kept in this browser
  const close = () => { m.hidden = true; m.classList.remove('showdetail'); $('.mlist', m).innerHTML = ''; picker = null; toSpot(opener); track(); };
  // a pick made before the class or level changed may no longer be on the list
  const known = new Set(items.map((i) => i.id)); let chosen = selected.filter((id) => known.has(id)); let q = ''; let focus = (innerWidth > 700 && chosen[0]) || null; // phones show one half at a time: start on the list
  let grp = ''; const fsel = {}; let fopen = false;
  const facetVals = (i, name) => [].concat(i.f?.[name] ?? []);
  const hasGroups = new Set(items.map((i) => i.group).filter(Boolean)).size > 1;
  const groups = hasGroups ? [...new Set(items.map((i) => i.group).filter(Boolean))] : [];
  const facetOpts = Object.fromEntries([...new Set(items.flatMap((i) => Object.keys(i.f || {})))]
    .map((n) => [n, [...new Set(items.flatMap((i) => facetVals(i, n)).filter((x) => x !== undefined && x !== null && x !== '').map(String))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))])
    .filter(([, v]) => v.length > 1));
  const facetNames = Object.keys(facetOpts);
  // facets where an item can have several values (Ability Score, Skill, Trait…) start as "must have all"
  const fmode = Object.fromEntries(facetNames.map((n) => [n, items.some((i) => facetVals(i, n).length > 1) ? 'and' : 'or']));
  m.innerHTML = `<div class="mbox ${grid ? 'cards' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="mhead"><b>${title}</b><button data-m="close" aria-label="ปิด">✕</button></div>
    <div class="mtools"><div class="mrow"><input id="mq" placeholder="ค้นหา..." aria-label="ค้นหา">${facetNames.length ? '<button class="fbtn" data-m="ftoggle">ตัวกรอง</button>' : ''}${cards ? `<span class="vsw" role="group" aria-label="รูปแบบการแสดง">${[['cards', '▦', 'การ์ด'], ['list', '☰', 'รายการ']].map(([v, i, l]) => `<button data-m="view" data-v="${v}" aria-pressed="${grid === (v === 'cards')}" title="แสดงเป็น${l}"><span aria-hidden="true">${i}</span> <span class="t">${l}</span></button>`).join('')}</span>` : ''}</div>
    ${hasGroups ? `<div class="groupchips"><button class="gchip on" data-g="">ทั้งหมด</button>${groups.map((v) => `<button class="gchip" data-g="${esc(v)}">${esc(v)}</button>`).join('')}</div>` : ''}
    ${facetNames.length ? `<div class="fpanel" hidden><div class="fhint muted">กด 1 ครั้ง <span class="pill in">เอา</span> · 2 ครั้ง <span class="pill out">ไม่เอา</span> · 3 ครั้ง ยกเลิก <button class="flink" data-m="fclear">ล้างทั้งหมด</button></div>${facetNames.map((n) => `<div class="fsec"><div class="fname">${esc(n)}<span><button class="fmode" data-m="fmode" data-f="${esc(n)}"></button><button class="flink" data-m="fclr" data-f="${esc(n)}">ล้าง</button></span></div><div class="fpills">${facetOpts[n].map((v) => `<button class="pill" data-m="pill" data-f="${esc(n)}" data-v="${esc(v)}">${esc(v)}</button>`).join('')}</div></div>`).join('')}</div>` : ''}</div>
    <div class="mbody"><div class="mlist" role="listbox" aria-label="${esc(title)}"${multi ? ' aria-multiselectable="true"' : ''}></div><div class="mright"><button class="mback" data-m="back">← กลับไปที่รายการ</button><div class="mtray"></div><div class="mdetail"></div></div></div>
    <div class="mfoot"></div></div>`;
  m.hidden = false;
  const drawFilters = () => {
    m.querySelectorAll('.pill[data-v]').forEach((p) => { const v = fsel[p.dataset.f]?.[p.dataset.v] || 0; p.classList.toggle('in', v === 1); p.classList.toggle('out', v === -1); });
    m.querySelectorAll('.fmode').forEach((x) => { const and = fmode[x.dataset.f] === 'and'; x.textContent = and ? 'ต้องมีทุกอัน' : 'มีอันใดก็ได้'; x.title = 'สีน้ำเงินหลายอัน: กดเพื่อสลับระหว่าง "ต้องมีทุกอัน" กับ "มีอันใดก็ได้"'; x.classList.toggle('and', and); });
    const n = activeCount(fsel); const fb = $('.fbtn', m);
    if (fb) { fb.textContent = `ตัวกรอง${n ? ` (${n})` : ''} ${fopen ? '▴' : '▾'}`; fb.classList.toggle('on', n > 0); }
    const fp = $('.fpanel', m); if (fp) fp.hidden = !fopen;
  };
  const byId = new Map(items.map((i) => [i.id, i]));
  const picHtml = (id) => { const u = cards?.pic(id); return u ? `<img loading="lazy" decoding="async" src="${esc(u)}" alt="">` : ''; };
  const rows = () => [...m.querySelectorAll('.mi')];
  // one row takes Tab; the arrow keys move between rows
  const roam = () => { const r = rows(), at = r.find((x) => x.dataset.id === focus) || r[0]; r.forEach((x) => { x.tabIndex = x === at ? 0 : -1; }); };
  const mark = () => { rows().forEach((x) => { const on = chosen.includes(x.dataset.id); x.classList.toggle('on', on); x.classList.toggle('focus', x.dataset.id === focus); x.setAttribute('aria-selected', on); const c = x.querySelector('input'); if (c) c.checked = on; }); roam(); };
  // search: letters and digits only, so "magic initiate w" finds "Magic Initiate (Wizard)"; words in Thai are compared as typed
  const found = (i) => { const t = `${i.label} ${i.sub || ''} ${cards?.alt?.(i.id) || ''}`, w = q.trim().toLowerCase(); return /[^\x00-\x7f]|\+\d/.test(w) ? t.toLowerCase().includes(w) : norm(w) ? norm(t).includes(norm(w)) : t.includes(w); };
  const drawList = () => {
    const el = $('.mlist', m); const top = el.scrollTop;
    const list = items.filter((i) => (!q.trim() || found(i))
      && (!grp || i.group === grp) && passes((n) => facetVals(i, n), fsel, fmode));
    el.innerHTML = `<div class="muted mcount">${list.length} รายการ</div>` + (list.map((i) => `<div class="mi ${chosen.includes(i.id) ? 'on' : ''} ${focus === i.id ? 'focus' : ''} ${i.disabled ? 'dis' : ''}" data-id="${esc(i.id)}" role="option" tabindex="-1" aria-selected="${chosen.includes(i.id)}"${i.disabled ? ' aria-disabled="true"' : ''}>${grid ? `<div class="cpic"><i>${esc(i.label[0])}</i>${picHtml(i.id)}</div>` : ''}${multi ? `<input type="checkbox" tabindex="-1" aria-hidden="true" ${chosen.includes(i.id) ? 'checked' : ''} ${i.disabled ? 'disabled' : ''}>` : ''}<span>${i.labelHtml || esc(i.label)}</span><small>${i.sub || ''}</small></div>`).join('') || '<p class="muted">ไม่พบ</p>');
    el.scrollTop = top; roam();
  };
  const drawRight = () => {
    $('.mtray', m).innerHTML = multi || chosen.length ? `<div class="tray"><b>เลือกแล้ว ${chosen.length}${multi ? '/' + max : ''}</b> ${chosen.map((id) => `<span class="chip x" data-id="${esc(id)}">${esc(byId.get(id)?.label || id)} <button data-m="rm" data-id="${esc(id)}" title="เอาออก">✕</button></span>`).join(' ') || '<span class="muted">ยังไม่ได้เลือก</span>'}</div>` : '';
    const d = $('.mdetail', m); d.innerHTML = focus ? (detail?.(byId.get(focus)) || '') : '<p class="muted">กดที่ชื่อเพื่ออ่านรายละเอียด</p>'; d.scrollTop = 0;
    hydrateLore(d); m.classList.toggle('showdetail', !!focus); track();
    $('.mfoot', m).innerHTML = multi ? `<button data-m="ok" class="primary">ตกลง (${chosen.length}/${max})</button>` : chosen.length ? '<button data-m="ok" class="primary">เลือก</button>' : '';
  };
  const toList = () => { const was = focus; focus = null; mark(); drawRight(); rows().find((x) => x.dataset.id === was)?.focus(); };
  const qi = $('#mq', m); qi.oninput = () => { q = qi.value; drawList(); };
  m.onclick = (ev) => {
    const b = ev.target.closest('[data-m]');
    if (b?.dataset.m === 'close') { close(); return; }
    if (b?.dataset.m === 'back') { toList(); return; }
    const g = ev.target.closest('.gchip');
    if (g) { grp = g.dataset.g; m.querySelectorAll('.gchip').forEach((x) => x.classList.toggle('on', x === g)); drawList(); return; }
    if (b?.dataset.m === 'view') {
      grid = viewMode(b.dataset.v) === 'cards'; $('.mbox', m).classList.toggle('cards', grid);
      m.querySelectorAll('[data-m="view"]').forEach((x) => x.setAttribute('aria-pressed', x === b));
      drawList(); const on = rows().find((x) => x.dataset.id === focus); on?.scrollIntoView({ block: 'nearest' }); return;
    }
    if (b?.dataset.m === 'ftoggle') { fopen = !fopen; drawFilters(); return; }
    if (b?.dataset.m === 'pill') {
      const f = (fsel[b.dataset.f] = fsel[b.dataset.f] || {}); const v = nextState(f[b.dataset.v] || 0);
      if (v) f[b.dataset.v] = v; else delete f[b.dataset.v];
      drawFilters(); drawList(); return;
    }
    if (b?.dataset.m === 'fmode') { fmode[b.dataset.f] = fmode[b.dataset.f] === 'and' ? 'or' : 'and'; drawFilters(); drawList(); return; }
    if (b?.dataset.m === 'fclr') { delete fsel[b.dataset.f]; drawFilters(); drawList(); return; }
    if (b?.dataset.m === 'fclear') { Object.keys(fsel).forEach((k) => delete fsel[k]); drawFilters(); drawList(); return; }
    if (b?.dataset.m === 'rm') { chosen = chosen.filter((x) => x !== b.dataset.id); mark(); drawRight(); return; }
    if (b?.dataset.m === 'ok') { close(); onDone(chosen); return; }
    const chip = ev.target.closest('.chip.x');
    if (chip) { focus = chip.dataset.id; mark(); drawRight(); return; }
    const it = ev.target.closest('.mi');
    if (it && !it.classList.contains('dis')) {
      const id = it.dataset.id; focus = id;
      if (multi) {
        if (chosen.includes(id)) chosen = chosen.filter((x) => x !== id);
        else if (chosen.length < max) chosen.push(id);
      } else chosen = [id];
      mark(); drawRight();
    }
  };
  m.onkeydown = (ev) => {
    if (ev.key === 'Escape') { ev.preventDefault(); close(); return; }
    const seen = (x) => x.offsetParent !== null;
    if (ev.key === 'Tab') { // Tab stays inside the window
      const f = [...m.querySelectorAll('button, input:not([tabindex="-1"]), select, a[href], summary, [tabindex="0"]')].filter((x) => !x.disabled && seen(x)), i = f.indexOf(document.activeElement);
      if (f.length && (ev.shiftKey ? i <= 0 : i === f.length - 1)) { ev.preventDefault(); f[ev.shiftKey ? f.length - 1 : 0].focus(); }
      return;
    }
    const r = rows(), at = r.indexOf(ev.target.closest('.mi'));
    if (ev.target === qi) { if (ev.key === 'ArrowDown' && r.length) { ev.preventDefault(); (r.find((x) => x.tabIndex === 0) || r[0]).focus(); } return; }
    if (at < 0) return;
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault(); const id = r[at].dataset.id;
      if (ev.key === 'Enter' && !multi && chosen[0] === id) { $('[data-m="ok"]', m)?.click(); return; } // Enter again takes it
      r[at].click(); if (seen(r[at])) r[at].focus(); else $('[data-m="ok"]', m)?.focus();
      return;
    }
    const cols = Math.max(1, r.filter((x) => x.offsetTop === r[0].offsetTop).length);
    const to = { ArrowDown: at + cols, ArrowUp: at - cols, ArrowRight: cols > 1 ? at + 1 : at, ArrowLeft: cols > 1 ? at - 1 : at, Home: 0, End: r.length - 1 }[ev.key];
    if (to === undefined) return;
    ev.preventDefault();
    if (to < 0) { qi.focus(); return; }
    const x = r[Math.min(to, r.length - 1)]; r.forEach((y) => { y.tabIndex = y === x ? 0 : -1; }); x.focus();
  };
  $('.mlist', m).addEventListener('error', (ev) => { if (ev.target.tagName === 'IMG') ev.target.remove(); }, true); // no picture: the letter behind it shows
  picker = { close, list: toList };
  drawFilters(); drawList(); drawRight(); qi.focus();
  // pictures from Notion may arrive after the window opened
  if (cards) { const box = $('.mbox', m); cards.ready.then(() => { if (!box.isConnected || m.hidden) return; rows().forEach((x) => { const p = $('.cpic', x); if (p && !$('img', p)) p.insertAdjacentHTML('beforeend', picHtml(x.dataset.id)); }); }); }
}

// Species and Background are picked from cards with the campaign's own pictures (Notion)
const cardsOf = (kind) => {
  const lore = (id) => loreOf(kind, kind === 'species' ? R.campSpecies(db, id) : R.campBackground(db, id));
  return { ready: loadLore(kind), pic: (id) => picturesOf(lore(id))[0] || '', alt: (id) => lore(id)?.props?.['ชื่อ'] || '' }; // alt: the name in Thai, for the search box
};

// Prerequisite line for picker details: readable text, what fails, what the DM must check
function prereqHtml(pre, why) {
  if (!pre && !why) return '';
  let h = pre?.text ? `<p class="${pre.ok ? 'muted' : 'warn'}">เงื่อนไข: ${esc(pre.text)} ${pre.ok ? '✔' : '✘'}</p>` : '';
  if (why) h += `<p class="warn">เลือกไม่ได้: ${esc(why)}</p>`;
  if (pre?.unknown?.length) h += `<p class="muted">DM ตรวจ: ${esc(pre.unknown.join(' · '))}</p>`;
  return h;
}
// Replicate Magic Item: a plan has no text of its own, so show the item it makes
function planText(id, name) {
  if (!/^Plan: /.test(id)) return '';
  const t = itemNote(db, name) || itemNote(db, name.replace(/^(.*) (\+\d)$/, '$2 $1'));
  return t ? `<pre class="stat">${esc(t)}</pre>` : '<p class="muted">รายการนี้ไม่มีคำอธิบายในเว็บ ดูรายละเอียดในหนังสือ</p>';
}
function spellDetail(s) {
  if (!s) return '';
  const time = (s.time || []).map((t) => `${t.number} ${t.unit}`).join(', ');
  const range = s.range?.distance ? `${s.range.distance.amount || ''} ${s.range.distance.type}` : s.range?.type || '';
  const comp = Object.entries(s.components || {}).map(([k, v]) => (k === 'm' ? `M (${tagsToText(typeof v === 'object' ? v.text : v)})` : k.toUpperCase())).join(', ');
  const dur = (s.duration || []).map((x) => x.type === 'timed' ? `${x.concentration ? 'Concentration, ' : ''}${x.duration.amount} ${x.duration.type}` : x.type).join(', ');
  return `<h3>${esc(s.name)}${star(s.name)} ${book(s.source)}</h3><p class="muted">${s.level ? 'Level ' + s.level : 'Cantrip'} · ${SCHOOL[s.school] || s.school}</p>
    <p><b>Casting Time:</b> ${esc(time)} · <b>Range:</b> ${esc(range)}<br><b>Components:</b> ${esc(comp)} · <b>Duration:</b> ${esc(dur)}</p>
    <div class="entries">${renderEntries(s.entries)}${s.entriesHigherLevel ? renderEntries(s.entriesHigherLevel) : ''}</div>`;
}
const SCHOOL = { A: 'Abjuration', C: 'Conjuration', D: 'Divination', E: 'Enchantment', V: 'Evocation', I: 'Illusion', N: 'Necromancy', T: 'Transmutation' };
const TIME = { action: 'Action', bonus: 'Bonus Action', reaction: 'Reaction' };
// prepare pickers: say why a spell is blocked (the class already always has it prepared) or that another feature always gives it
const alwaysNote = (it, name, ap) => {
  if (ap.same.has(name)) it.sub += ` · เตรียมไว้เสมออยู่แล้ว (${esc(ap.same.get(name))}) ไม่ต้องเตรียมซ้ำ`;
  else if (ap.other.has(name)) it.sub += ` · เตรียมไว้เสมอจาก ${esc(ap.other.get(name))} อยู่แล้ว`;
  return it;
};
const spellItem = (s, taken) => ({
  id: s.name, label: s.name, labelHtml: `${esc(s.name)}${star(s.name)}`,
  sub: `${s.level ? 'Lv ' + s.level : 'Cantrip'} · ${SCHOOL[s.school] || ''} · ${db.campaign.sourceAbbr[s.source] || s.source}${s.duration?.some((x) => x.concentration) ? ' · C' : ''}${s.meta?.ritual ? ' · R' : ''}`,
  disabled: taken?.has(s.name), data: s,
  f: {
    Level: s.level ? `Level ${s.level}` : 'Cantrip', School: SCHOOL[s.school] || s.school,
    'Casting Time': (s.time || []).map((t) => TIME[t.unit] || 'นานกว่า 1 Action'),
    Concentration: s.duration?.some((x) => x.concentration) ? 'ใช่' : 'ไม่', Ritual: s.meta?.ritual ? 'ใช่' : 'ไม่',
    'ความเสียหาย': s.damageInflict || [], Save: (s.savingThrow || []).map((x) => x[0].toUpperCase() + x.slice(1)),
    หนังสือ: db.campaign.sourceAbbr[s.source] || s.source,
  },
});

// ---------- events ----------
function onClick(ev) {
  const b = ev.target.closest('[data-action]');
  if (!b || b.tagName === 'INPUT') return;
  const a = b.dataset.action;
  const d = R.derive(db, st);
  if (a === 'tab') { enterTab(b.dataset.tab); render(); window.scrollTo(0, 0); }
  if (a === 'pickSpecies') {
    openPicker({
      title: 'เลือก Species', cards: cardsOf('species'), selected: st.species.sheet ? [st.species.sheet] : [], items: db.campaign.species.map((s) => {
        const r = db.raceByKey.get(key(s.race, s.source));
        // traits of the version this entry uses (High Elf = the High Elf lineage only); a pick-your-version entry gets all of its versions
        const vers = s.chooseVersion ? R.speciesVersions(db, s).map((v) => v._versionName) : [s.version || ''];
        const tr = speciesTraits(vers.map((v) => R.getRace(db, { species: { sheet: s.sheet, version: v } })));
        return { id: s.sheet, label: s.sheet, sub: s.book, group: groupOf('species', loreOf('species', s)), f: { Size: (r?.size || []).map((z) => ({ S: 'Small', M: 'Medium', L: 'Large' }[z] || z)), 'Creature Type': (r?.creatureTypes || ['humanoid']).map((t) => (typeof t === 'string' ? t[0].toUpperCase() + t.slice(1) : t)), Trait: tr.Trait, Resistance: tr.Resistance, Immunity: tr.Immunity, ตัวเลือกย่อย: s.options.length || s.chooseVersion ? 'มี' : 'ไม่มี', หนังสือ: s.book } };
      }),
      detail: (it) => { const sp = R.campSpecies(db, it.id); const r = db.raceByKey.get(key(sp.race, sp.source)); return `<h3>${esc(sp.display)}</h3><p class="muted">ใช้ stat ของ ${esc(sp.version || sp.race)} ${book(sp.source)}</p>${loreCard('species', sp, renderEntries(r?.entries || []), 'Trait (กฎ)') || renderEntries(r?.entries || [])}`; },
      onDone: ([id]) => { if (!id || st.species.sheet === id) return; update((s) => { dropSource(s, 'species', 'species'); s.species = { sheet: id, version: '', option: '', size: '', choices: {} }; }); },
    });
  }
  if (a === 'pickBackground') {
    openPicker({
      title: 'เลือก Background', cards: cardsOf('background'), selected: st.background.sheet ? [st.background.sheet] : [], items: db.campaign.backgrounds.map((b) => {
        const bg = db.bgByKey.get(key(b.name, b.source));
        const ab = R.bgAbilities(bg).map((a) => R.ABIL_SHORT[a]);
        // a background whose fixed feat needs another species (Changeling Traveler) cannot be picked
        const why = bg ? R.bgFeatProblem(db, st, d, bg) : '';
        return { id: b.sheet, label: b.sheet, sub: `${ab.join('/')} · ${R.bgSkills(bg || {}).join(', ')} · ${b.book}${why ? ` · <span class="warn">${esc(why)}</span>` : ''}`, disabled: !!why && st.background.sheet !== b.sheet, why, group: groupOf('background', loreOf('background', b)), f: { 'Ability Score': ab, Skill: R.bgSkills(bg || {}), Tool: backgroundTools(bg), Language: backgroundLangs(bg), 'Origin Feat': b.feat || '', หนังสือ: b.book, เลือกได้: why ? 'ไม่ได้' : 'ได้' } };
      }),
      detail: (it) => { const cb = R.campBackground(db, it.id); const bg = db.bgByKey.get(key(cb.name, cb.source)); return `<h3>${esc(cb.display)}</h3>${it.why ? `<p class="warn">เลือกไม่ได้: ${esc(it.why)}</p>` : ''}<p class="muted">ใช้ stat ของ ${esc(cb.name)} ${book(cb.source)}</p>${loreCard('background', cb, renderEntries(bg?.entries || [])) || renderEntries(bg?.entries || [])}`; },
      onDone: ([id]) => { if (!id || st.background.sheet === id) return; update((s) => { dropSource(s, 'bg', 'bg'); dropGearPicks(s, 'b'); s.background = { ...R.newCharacter().background, sheet: id }; }); },
    });
  }
  if (a === 'pickFeat') {
    const lists = b.dataset.lists.split(',');
    const extra = JSON.parse(b.dataset.extra || '[]');
    const slot = b.dataset.slot || ''; const fsCls = b.dataset.cls || '';
    const lvl = R.slotLevel(slot, d);
    const cur = getPath(st, b.dataset.path);
    // feats already taken in another slot (unless the data says they can repeat)
    const takenFeat = new Map(d.feats.filter((f) => f.slot !== slot).map((f) => [R.featKey(f), f]));
    const items = R.featPickerItems(db, lists, extra);
    openPicker({
      title: lists.includes('fightingStyles') ? 'เลือก Fighting Style' : 'เลือก Feat',
      selected: cur ? items.filter((i) => i.feat.name === cur.name && i.feat.source === cur.source && (!cur.sheet || i.feat.sheet === cur.sheet)).map((i) => i.id).slice(0, 1) : [],
      items: items.map((it) => {
        const f = it.feat; const fd = R.getFeat(db, f);
        const pre = fd?.prerequisite ? R.checkPrereq(db, st, d, fd.prerequisite, { charLevel: lvl, slot }) : null;
        const fsOk = fsCls ? R.fsAllowed(fd, fsCls) : { ok: true };
        const dup = takenFeat.get(R.featKey(f));
        const dupBad = dup && (!fd?.repeatable || (R.featListKey(dup) && f.variant && R.featKey(dup) === R.featKey(f) && R.featListKey(dup) === R.featListKey(f)));
        const why = [!fsOk.ok && fsOk.why, pre && !pre.ok && `ไม่ผ่านเงื่อนไข: ${pre.why}`, dupBad && `มีแล้ว (${dup.from})`].filter(Boolean).join(' · ');
        const abil = (fd?.ability || []).flatMap((x) => (x.choose ? x.choose.from : Object.keys(x).filter((k) => R.ABIL.includes(k)))).map((a) => R.ABIL_SHORT[a]);
        return { id: it.id, label: it.label, labelHtml: `${esc(it.label)}${star(f.name)}`, sub: `${f.source ? db.campaign.sourceAbbr[f.source] || f.source : 'ไม่มีข้อมูล'}${abil.length ? ' · +1 ' + abil.join('/') : ''}${pre?.text ? ' · ' + esc(pre.text) : ''}${why ? ` · <span class="warn">${esc(why)}</span>` : ''}`,
          group: it.group, disabled: !!why, feat: f, fd, pre, why,
          f: { 'ประเภท Feat': featCategory(fd), 'เพิ่ม Ability': abil.length ? abil : ['ไม่เพิ่ม'], เงื่อนไข: featPrereqs(fd), 'มี Spell': fd?.additionalSpells ? 'ใช่' : 'ไม่', หนังสือ: f.source ? db.campaign.sourceAbbr[f.source] || f.source : 'ไม่มีข้อมูล', เลือกได้: why ? 'ไม่ได้' : 'ได้' } };
      }),
      detail: (it) => `<h3>${esc(it.label)}${star(it.feat.name)}</h3>${prereqHtml(it.pre, it.why)}${renderEntries(it.fd?.entries || []) || '<p class="muted">ไม่มีรายละเอียดในเว็บ ดูในหนังสือ</p>'}`,
      onDone: ([id]) => {
        const it = items.find((x) => x.id === id); if (!it || (cur && JSON.stringify(cur) === JSON.stringify(it.feat))) return; // the same feat again: its choices stay
        update((s) => {
          setPath(s, b.dataset.path, { ...it.feat });
          if (slot) R.clearFeatSlot(s, slot);
          else if (b.dataset.path.endsWith('.feat')) setPath(s, b.dataset.path.replace(/\.feat$/, '.featChoices'), {});
        });
      },
    });
  }
  if (a === 'pickSubclass') {
    const i = +b.dataset.i; const cls = st.levels[i].cls;
    openPicker({
      title: `เลือก Subclass ของ ${cls}`,
      selected: st.levels[i].subclass ? [st.levels[i].subclass] : [],
      items: R.campSubclasses(db, cls).map((s) => { const sc = R.getSubclass(db, cls, s.sheet); return { id: s.sheet, label: s.name, labelHtml: `${esc(s.name)} ${s.warn ? '⚠️' : ''}`, sub: s.book, s, f: { หนังสือ: s.book, 'ร่าย Spell': sc?.casterProgression ? 'ใช่' : sc?.additionalSpells ? 'ได้ Spell เพิ่ม' : 'ไม่' } }; }),
      detail: (it) => {
        const sc = R.getSubclass(db, cls, it.id);
        const fs = (sc?.subclassFeatures || []).map((r) => db.getSubclassFeature(r)).filter(Boolean);
        return `<h3>${esc(it.label)} ${book(it.s.source)}</h3>${it.s.warn ? '<p class="warn">⚠️ Subclass นี้ DM จะตรวจละเอียดเป็นพิเศษ</p>' : ''}${fs.map((f) => `<p class="h4"><b>Level ${f.level}: ${esc(f.name)}</b></p>${renderEntries(f.entries)}`).join('')}`;
      },
      onDone: ([id]) => update((s) => {
        if (s.levels[i].subclass !== id) { delete s.levels[i].subSkills; delete s.levels[i].subExpertise; R.clearPicks(s, `sub:${cls}|`); }
        s.levels[i].subclass = id;
        R.pruneLevels(db, s); // options and feature choices of the subclass picked before
      }),
    });
  }
  if (a === 'pickOptional') {
    const i = +b.dataset.i; const name = b.dataset.name; const count = +b.dataset.count;
    const fts = (b.dataset.ft || '').split(',').filter(Boolean); const pt = b.dataset.pt;
    const takenElsewhere = new Set(d.optionals.flatMap((o) => o.chosen).filter((x) => !(st.levels[i].options?.[name] || []).includes(x)));
    let opts = db.campaign.otherOptions.filter((o) => (pt ? o.type === pt : (o.featureType || []).some((f) => fts.some((x) => f === x || f.startsWith(x.split(':')[0]))) || (!o.featureType && fts.includes('EI') && o.type === 'Invocation')));
    // not in the sheet menu (e.g. Adventurer Talent): take them from the data; the sheet accepts "Type: Name"
    if (!opts.length && !pt) opts = db.optionalfeatures.filter((x) => (x.featureType || []).some((f) => fts.includes(f)))
      .map((x) => ({ sheet: `${name}: ${x.name}`, name: x.name, source: x.source, type: name }));
    // prerequisites are judged at the final level of this class (2024: an invocation can be swapped on level up)
    const ctx = { charLevel: d.level, cls: st.levels[i].cls, classLevel: d.classLevels[st.levels[i].cls] };
    const mine = st.levels[i].options?.[name] || [];
    openPicker({
      title: name, multi: true, max: count, selected: mine,
      items: opts.map((o) => {
        const of = db.optionalfeatures.find((x) => x.name === o.name && x.source === o.source);
        const pre = of?.prerequisite ? R.checkPrereq(db, st, d, of.prerequisite, ctx) : null;
        const why = [takenElsewhere.has(o.sheet) && 'เลือกไว้แล้วใน Level อื่น', pre && !pre.ok && `ไม่ผ่านเงื่อนไข: ${pre.why}`].filter(Boolean).join(' · ');
        return { id: o.sheet, label: o.name, sub: `${o.source ? db.campaign.sourceAbbr[o.source] || o.source : ''}${pre?.text ? ' · ' + esc(pre.text) : ''}${why ? ` · <span class="warn">${esc(why)}</span>` : ''}`, disabled: !!why && !mine.includes(o.sheet), of, pre, why,
          f: { หนังสือ: o.source ? db.campaign.sourceAbbr[o.source] || o.source : 'ไม่มีข้อมูล', 'มีเงื่อนไข': of?.prerequisite ? 'มี' : 'ไม่มี', เลือกได้: why ? 'ไม่ได้' : 'ได้' } };
      }),
      detail: (it) => `<h3>${esc(it.label)}</h3>${prereqHtml(it.pre, it.why)}${it.of?.entries ? renderEntries(it.of.entries) : planText(it.id, it.label)}`,
      onDone: (ids) => update((s) => { setPath(s, `levels.${i}.options.${name}`, ids); }),
    });
  }
  if (a === 'pickSpells') {
    const i = +b.dataset.i; const kind = b.dataset.kind; const count = +b.dataset.count; const list = b.dataset.list; const maxL = +b.dataset.max;
    const cls = st.levels[i].cls;
    const ci = d.spellcasting.find((x) => x.cls === cls);
    const mine = new Set(st.levels[i].spells?.[kind] || []);
    const taken = new Set([...(ci?.chosen[kind] || [])].filter((n) => !mine.has(n)));
    let pool;
    if (b.dataset.frombook && kind === 'prepared') {
      const bookNames = [...(ci?.chosen.book || []), ...d.grants.filter((g) => g.owner === cls && g.kind === 'known').flatMap((g) => g.picked || [])];
      pool = bookNames.map((n) => db.spellByName.get(norm(n))).filter((s) => s && s.level > 0 && s.level <= maxL);
    } else {
      const expanded = d.grants.filter((g) => g.owner === cls && g.kind === 'expanded').flatMap((g) => R.expandedSpells(db, g));
      pool = [...new Set([...spellFilter(db, `class=${list}`), ...expanded])].filter((s) => (kind === 'cantrips' ? s.level === 0 : s.level >= 1 && s.level <= maxL));
    }
    const ap = R.alwaysPrepared(db, d, cls);
    if (kind === 'prepared') for (const n of ap.same.keys()) taken.add(n);
    if (kind === 'book') for (const g of d.grants) if (g.owner === cls && g.toBook) for (const n of g.picked || []) if (!mine.has(n)) taken.add(n);
    // a cantrip the character already has from a species/feat/subclass/option can't be picked again
    if (kind === 'cantrips') for (const g of d.grants) for (const n of g.picked || []) if (db.spellByName.get(norm(n))?.level === 0 && !mine.has(n)) taken.add(n);
    openPicker({
      title: `${cls}: ${{ cantrips: 'Cantrip', book: 'Spell ลงตำราเวท', prepared: 'Spell ที่เตรียม' }[kind]}`, multi: true, max: count, selected: [...mine],
      items: pool.map((s) => (kind === 'prepared' ? alwaysNote(spellItem(s, taken), s.name, ap) : spellItem(s, taken))), detail: (it) => spellDetail(it.data),
      onDone: (ids) => update((s) => { setPath(s, `levels.${i}.spells.${kind}`, ids); }),
    });
  }
  if (a === 'pickPrepared') {
    const cls = b.dataset.cls; const ci = d.spellcasting.find((x) => x.cls === cls);
    const ap = R.alwaysPrepared(db, d, cls); const always = new Set(ap.same.keys());
    let pool;
    if (ci.bookMax) {
      const names = [...ci.chosen.book, ...d.grants.filter((g) => g.owner === cls && g.kind === 'known').flatMap((g) => g.picked || [])];
      pool = names.map((n) => db.spellByName.get(norm(n))).filter((s) => s && s.level > 0 && s.level <= ci.maxLevel);
    } else {
      const expanded = d.grants.filter((g) => g.owner === cls && g.kind === 'expanded').flatMap((g) => R.expandedSpells(db, g));
      pool = [...new Set([...spellFilter(db, `class=${ci.listClass}`), ...expanded])].filter((s) => s.level >= 1 && s.level <= ci.maxLevel);
    }
    pool = [...new Map(pool.map((s) => [s.name, s])).values()].sort((x, y) => y.level - x.level || x.name.localeCompare(y.name));
    openPicker({
      title: `${cls}: เลือก Spell ที่เตรียม (${ci.preparedMax})`, multi: true, max: ci.preparedMax, selected: ci.chosen.prepared,
      items: pool.map((s) => alwaysNote(spellItem(s, always), s.name, ap)), detail: (it) => spellDetail(it.data),
      onDone: (ids) => update((s) => { s.prepared = s.prepared || {}; s.prepared[cls] = ids; }),
    });
  }
  if (a === 'pickGrant') {
    const g = d.grants.find((x) => x.id === b.dataset.id);
    // spells the character already has from another source can't be picked again here
    const taken = R.grantTaken(db, d, g);
    for (const n of g.picked || []) taken.delete(n);
    const gAlways = new Map(d.grants.filter((x) => x.id !== g.id && (x.kind === 'prepared' || x.kind === 'innate') && x.fixed).flatMap((x) => (x.picked || []).map((n) => [n, x.label])));
    openPicker({
      title: `เลือก Spell (${g.label})`, multi: true, max: g.count, selected: g.picked || [],
      items: g.options.map((s) => { const it = spellItem(s, taken); if (taken.has(s.name)) it.sub += ` · มีแล้ว: ${esc(taken.get(s.name))}`; else if (gAlways.has(s.name)) it.sub += ` · เตรียมไว้เสมออยู่แล้วจาก ${esc(gAlways.get(s.name))} (เลือกซ้ำได้ตามกฎ)`; return it; }), detail: (it) => spellDetail(it.data),
      onDone: (ids) => update((s) => { s.grants = s.grants || {}; s.grants[g.id] = ids; }),
    });
  }
  if (a === 'pickTools' || a === 'pickLangs') {
    const tool = a === 'pickTools';
    const c = (tool ? d.toolChoices : d.langChoices).find((x) => x.id === b.dataset.id); if (!c) return;
    const taken = tool ? R.toolTaken(d, c.id) : R.langTaken(st, d, c.id);
    const typeOf = (n) => R.TOOL_TYPES[R.toolItems(db).find((t) => t.name === n)?.type] || 'เล่มอื่น';
    openPicker({
      title: `${tool ? 'เลือก Tool' : 'เลือกภาษา'} (${c.label})`, multi: true, max: c.count, selected: c.picked,
      items: c.options.map((n) => {
        const why = taken.has(n) && !c.picked.includes(n) ? `มีแล้ว: ${taken.get(n)}` : '';
        return { id: n, label: n, sub: [tool && typeOf(n), !tool && RARE_LANGUAGES.includes(n) && 'ภาษาหายาก', why && `<span class="warn">${esc(why)}</span>`].filter(Boolean).join(' · '), disabled: !!why, why, f: tool ? { ประเภท: typeOf(n) } : { ประเภท: RARE_LANGUAGES.includes(n) ? 'ภาษาหายาก' : 'ภาษามาตรฐานและภาษาเผ่า' } };
      }),
      detail: (it) => `<h3>${esc(it.label)}</h3>${it.why ? `<p class="warn">${esc(it.why)}</p>` : ''}<p class="muted">${esc(c.what)}</p>`,
      onDone: (ids) => update((s) => { const k = tool ? 'tools' : 'langs'; s[k] = s[k] || {}; s[k][c.id] = ids; }),
    });
  }
  if (a === 'pickMastery') {
    const i = +b.dataset.i; const count = +b.dataset.count;
    const mine = st.levels[i].mastery || [];
    const other = new Set(d.mastery.chosen.filter((n) => !mine.includes(n)));
    openPicker({
      title: `Weapon Mastery (Level ${i + 1})`, multi: true, max: count, selected: mine,
      items: d.mastery.options.map((w) => ({ id: w.name, label: w.name, sub: `${esc(w.mastery)} · ${w.category === 'simple' ? 'Simple' : 'Martial'} ${w.ranged ? 'Ranged' : 'Melee'}${other.has(w.name) ? ' · <span class="warn">เลือกไว้แล้วใน Level อื่น</span>' : ''}<br>${esc(masteryShort(w.mastery))}`,
        disabled: other.has(w.name), w, f: { Mastery: w.mastery, ประเภท: `${w.category === 'simple' ? 'Simple' : 'Martial'} ${w.ranged ? 'Ranged' : 'Melee'}` } })),
      detail: (it) => `<h3>${esc(it.label)}</h3><p><b>Mastery: ${esc(it.w.mastery)}</b><br>${esc(masteryShort(it.w.mastery))}</p>${masteryRule(it.w.mastery)}${renderEntries(db.items.find((x) => x.name === it.label && ['XPHB', 'XDMG'].includes(x.source))?.entries || [])}`,
      onDone: (ids) => update((s) => { s.levels[i].mastery = ids; }),
    });
  }
  if (a === 'unprep') update((s) => { s.prepared[b.dataset.cls] = (s.prepared[b.dataset.cls] || []).filter((x) => x !== b.dataset.n); });
  if (a === 'pb') {
    const ab = b.dataset.ab; const dd = +b.dataset.d;
    update((s) => {
      const v = +s.base[ab] + dd;
      const cost = R.ABIL.reduce((t, k) => t + (R.POINT_BUY_COST[k === ab ? v : s.base[k]] ?? 99), 0);
      if (v >= 8 && v <= 15 && cost <= 27) s.base[ab] = v;
    });
  }
  if (a === 'home') { if (RB) return; save(); atHome = true; render(); window.scrollTo(0, 0); return; }
  if (a === 'startCreate') { const five = b.dataset.level === '5'; show('', { ...R.newCharacter(), levels: Array.from({ length: five ? 5 : 1 }, () => ({ cls: '' })), start5: five, seen: [] }); return; }
  if (a === 'setStart') {
    const n = +b.dataset.level; if (n === st.levels.length && !!st.start5 === (n === 5)) return;
    if (n === 1 && st.levels.slice(1).some((l) => l.cls) && !confirm('เปลี่ยนเป็น Level 1 ตัวเลือกของ Level 2 ขึ้นไปจะหายไป เปลี่ยนไหม')) return;
    update((s) => { while (s.levels.length < n) s.levels.push({ cls: s.levels[s.levels.length - 1]?.cls || '' }); s.levels.length = n; s.start5 = n === 5; if (n === 1) delete s.magicItem; R.pruneLevels(db, s); }); return;
  }
  if (a === 'foldLv') { const i = +b.dataset.i; if (fold.has(i)) fold.delete(i); else fold.add(i); render(); return; }
  if (a === 'foldAll') { foldDone(d); render(); return; }
  if (a === 'openDraft') { const o = Drafts.load(b.dataset.id); try { if (o) show(b.dataset.id, o); else render(); } catch (e) { console.error(e); alert('เปิดตัวละครนี้ไม่ได้ ข้อมูลอาจเสียหาย'); } return; }
  if (a === 'delDraft') {
    if (T.tally.busy) { alert('Tally กำลังกรอก Sheet อยู่ รอให้เสร็จก่อน'); return; }
    const o = Drafts.load(b.dataset.id);
    if (o && !confirm(`ลบ ${o.name || 'ตัวละครที่ยังไม่มีชื่อ'} (${draftClass(o)}) ออกจากเบราว์เซอร์นี้? กู้คืนไม่ได้ (Sheet ที่ทำไปแล้วไม่ถูกลบ)`)) return;
    if (b.dataset.id === Drafts.current()) st = R.newCharacter();
    Drafts.remove(b.dataset.id); render(); return;
  }
  if (a === 'pickWildShape') {
    const ws = lastD.wildShape; if (!ws) return;
    const SZ = { T: 'Tiny', S: 'Small', M: 'Medium', L: 'Large', H: 'Huge', G: 'Gargantuan' };
    openPicker({
      title: `Wild Shape: Beast form (${ws.count} form, CR สูงสุด ${crText(ws.maxCR)})`, multi: true, max: ws.count, selected: ws.chosen,
      items: (db.beasts || []).filter((m) => !formProblem(m, ws)).map((m) => ({
        id: m.name, label: m.name, sub: `CR ${crText(crNum(m.cr))} · ${(m.size || []).map((x) => SZ[x]).join('/')}${m.speed?.fly ? ' · บิน' : ''}${m.speed?.swim ? ' · ว่ายน้ำ' : ''}${m.speed?.climb ? ' · ปีน' : ''}`,
        m, f: { CR: crText(crNum(m.cr)), Size: (m.size || []).map((x) => SZ[x]), การเคลื่อนที่: Object.keys(m.speed || {}).filter((k) => k !== 'canHover') },
      })),
      detail: (it) => `<h3>${esc(it.label)}</h3><pre class="stat">${esc(beastText(it.m))}</pre>`,
      onDone: (ids) => update((s) => { s.wildShape = ids; }),
    });
    return;
  }
  if (a === 'shopBuy') {
    const S = shopState(db, st, computeEquipment(lastD)), off = isCrafter(d), price = (x) => { const cp = crafterPrice(db, x, off); return `${priceText(cp)}${cp !== x.cp ? ` <s>${priceText(x.cp)}</s>` : ''}`; };
    openPicker({
      title: `ซื้อของ (เงิน ${S.money.text})`, multi: true, max: 50, selected: [],
      items: catalog(db).map((x) => ({ id: x.id, label: x.name, group: x.cat, sub: `${price(x)}${x.sub ? ' · ' + esc(x.sub) : ''}`, x, f: x.spell ? { 'Spell Level': x.spell.level ? String(x.spell.level) : 'Cantrip' } : {} })),
      detail: (it) => `<h3>${esc(it.label)}</h3><p><b>${price(it.x)}</b>${it.x.sub ? ` · ${esc(it.x.sub)}` : ''}</p><pre class="stat">${esc(it.x.service ? 'Spellcasting Service: วัด ศาลเจ้า คลินิก หรือจอมเวทรับจ้างร่ายให้ ต้องไปถึงเมืองนั้นเอง (R04)' : itemNote(db, it.x.name, it.x.src) || '')}</pre>`,
      onDone: (ids) => update((s) => {
        s.shop = s.shop || { log: [] }; s.shop.log = s.shop.log || [];
        for (const id of ids) {
          const x = catalogEntry(db, id); if (!x) continue;
          const same = s.shop.log.find((l) => l.act === 'buy' && l.id === id);
          if (same && !x.service) same.qty += 1;
          else s.shop.log.push({ act: 'buy', id, name: x.name, src: x.src, cp: x.cp, qty: 1, service: !!x.service, sub: x.cat });
        }
      }),
    });
    return;
  }
  if (a === 'shopOwn') {
    const say = (t) => { $('#ownErr').textContent = t; }, cp = Math.round(+$('#ownPrice').value * +$('#ownUnit').value), q = Math.floor(+$('#ownQty').value), g = customGood($('#ownName').value, cp, $('#ownW').value);
    if (!$('#ownName').value.trim()) return say('ใส่ชื่อของก่อน'); if (!(cp >= 1)) return say('ใส่ราคาต่อชิ้นก่อน'); if (!g || !(q >= 1 && q <= 999)) return say('ตรวจชื่อ ราคา จำนวน และน้ำหนักอีกครั้ง');
    const book = listedPrice(db, g.name); if (cp < book) return say(`${g.name} มีราคาในหนังสืออยู่แล้ว ${priceText(book)} เลือกจากรายการของร้าน หรือใส่ราคาตั้งแต่ราคานี้ขึ้นไป`);
    if ((/[+]\d/.test(g.name) || db.items.some((i) => norm(i.name) === norm(g.name) && i.rarity && i.rarity !== 'none' && !/^(P|SC)\b/.test(i.type || ''))) && !confirm(`${g.name} เป็น Magic Item ซึ่งร้านค้าไม่ขายตาม R04 ซื้อได้เฉพาะที่ DM อนุญาต เพิ่มลงรายการไหม`)) return;
    update((s) => { s.shop = s.shop || { log: [] }; s.shop.log = s.shop.log || []; const same = s.shop.log.find((l) => l.act === 'buy' && l.id === g.id); if (same) same.qty += q; else s.shop.log.push({ act: 'buy', ...g, qty: q, sub: 'พิมพ์เอง' }); });
    return;
  }
  if (a === 'shopQty') update((s) => { const x = s.shop.log[+b.dataset.i]; x.qty = Math.max(1, x.qty + +b.dataset.d); });
  if (a === 'shopDel') update((s) => { s.shop.log.splice(+b.dataset.i, 1); });
  if (a === 'shopSell') update((s) => {
    s.shop = s.shop || { log: [] }; s.shop.log = s.shop.log || [];
    const n = b.dataset.n; const src = b.dataset.src || undefined; const half = sellPrice(db, n, src, b.dataset.cost);
    const same = s.shop.log.find((l) => l.act === 'sell' && l.name === n);
    if (same) same.qty += 1; else s.shop.log.push({ act: 'sell', name: n, src, cp: half, qty: 1, sub: sellsFull(db, n, src) ? 'เต็มราคา' : 'ครึ่งราคา' });
  });
  if (a === 'copyShop') copyBox(b, '#shopsum');
  if (a === 'addLevel') update((s) => { s.levels.push({ cls: s.levels[s.levels.length - 1]?.cls || '' }); });
  if (a === 'removeLevel') { if (confirm('ลบ Level สุดท้าย และตัวเลือกของ Level นั้น?')) update((s) => { s.levels.pop(); }); }
  if (a === 'tallyLogin') { save(); T.login(); return; }
  if (a === 'tallyLogout') { T.logout(); showWho(); render(); return; }
  if (a === 'tallyBot') { (navigator.clipboard ? navigator.clipboard.writeText(T.tally.bot) : Promise.reject()).then(() => { b.textContent = '✔ คัดลอกแล้ว'; }, () => { b.textContent = 'ลากเลือกแล้วคัดลอกเอง'; }); return; }
  if (a === 'tallyCopy') { (navigator.clipboard ? navigator.clipboard.writeText(`${T.tally.done.link}\n\n${$('#summary')?.value || ''}`) : Promise.reject()).then(() => { b.textContent = '✔ คัดลอกแล้ว'; }, () => { b.textContent = 'คัดลอกไม่ได้ ใช้ลิงก์และสรุปด้านล่าง'; }); return; }
  if (a === 'tallyFill') { tallyFill($('#tallylink')?.value.trim() || ''); return; }
  if (a === 'copySummary') copyBox(b, '#summary');
  if (a === 'download') {
    // the file holds what the Sheet needs too (menu Halcyon → นำเข้า in the Sheet), and opens back in the web
    const blob = new Blob([JSON.stringify(sheetPayloadNow(), null, 1)], { type: 'application/json' });
    const u = URL.createObjectURL(blob); const l = document.createElement('a');
    l.href = u; l.download = `${(st.name || '').replace(/[^\w฀-๿ -]/g, '').trim() || 'character'}.json`; l.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); // Safari still reads it after the click
  }
}

// Copy a text box; where the browser does not allow it, select the text for Ctrl+C
function copyBox(b, box) {
  const fallback = () => { const t = $(box); if (!t) return; t.focus(); t.select(); b.textContent = 'คัดลอกอัตโนมัติไม่ได้: กด Ctrl+C ในกล่องข้อความ'; };
  try { navigator.clipboard.writeText($(box).value).then(() => { b.textContent = '✔ คัดลอกแล้ว'; }, fallback); } catch { fallback(); }
}
// open a character from a .json file's text or a code from an old-menu sheet (HC1:… or JSON)
async function readCode(txt) {
  txt = String(txt || '').replace(/^﻿/, '').trim();
  if (!txt.startsWith('HC1:')) return JSON.parse(txt);
  const bytes = Uint8Array.from(atob(txt.slice(4).replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  return JSON.parse(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
}
function openCharacter(o) {
  o = o?.state && o.app ? o.state : o;
  if (!o || !Array.isArray(o.levels)) throw new Error('not a character');
  show('', o);
}

function onChange(ev) {
  const t = ev.target;
  if (t.dataset.action === 'upload') {
    const f = t.files[0]; if (!f) return;
    f.text().then(readCode).then(openCharacter).catch(() => alert('ไฟล์ไม่ถูกต้อง'));
    t.value = '';
    return;
  }
  if (t.dataset.special === 'bgasi') {
    update((s) => {
      const two = t.dataset.path === 'bg.asi2' ? t.value : Object.keys(s.background.asi || {}).find((k) => +s.background.asi[k] === 2);
      const one = t.dataset.path === 'bg.asi1' ? t.value : Object.keys(s.background.asi || {}).find((k) => +s.background.asi[k] === 1);
      s.background.asi = {}; if (two) s.background.asi[two] = 2; if (one && one !== two) s.background.asi[one] = 1;
    });
    return;
  }
  if (t.dataset.special === 'bgasi3') {
    update((s) => { const cur = Object.fromEntries(Object.entries(s.background.asi || {}).filter(([, v]) => +v === 1)); if (t.checked) { if (Object.keys(cur).length < 3) cur[t.value] = 1; } else delete cur[t.value]; s.background.asi = cur; });
    return;
  }
  if (t.dataset.multi) {
    const path = t.dataset.multi; const max = +t.dataset.max;
    update((s) => { let cur = getPath(s, path) || []; if (t.checked) { if (cur.length < max) cur = [...cur, t.value]; } else cur = cur.filter((x) => x !== t.value); setPath(s, path, cur); });
    return;
  }
  if (t.dataset.path && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && t.type === 'text'))) { if (/Url$/.test(t.dataset.path)) render(); return; }
  if (t.dataset.path) {
    const p = t.dataset.path; const v = t.type === 'checkbox' ? t.checked : t.type === 'number' || /^base\./.test(p) ? +t.value : t.value;
    update((s) => {
      const m = p.match(/^levels\.(\d+)\.cls$/);
      if (m) { if (+m[1] === 0 && s.levels[0].cls && s.levels[0].cls !== v) { s.equipment.classOpt = 'A'; dropGearPicks(s, 'c'); } const first = !s.levels[+m[1]].cls, was = s.levels[0].cls; const all = !RB && v && +m[1] === 0 && !first && s.levels.length > 1 && s.levels.every((l) => l.cls === was) && confirm(`เปลี่ยนทุก Level จาก ${was} เป็น ${v} เลยไหม\n(กดยกเลิก = เปลี่ยนเฉพาะ Level 1)`); R.changeLevelClass(db, s, +m[1], v); if (first) s.levels.forEach((l, j) => { if (j > 0 && !l.cls) R.changeLevelClass(db, s, j, v); }); if (all) s.levels.forEach((l, j) => { if (j) R.changeLevelClass(db, s, j, v); }); return; }
      setPath(s, p, v);
      if (p === 'background.asiMode') s.background.asi = {};
      if (p === 'abilityMethod') s.base = v === 'array' ? { str: '', dex: '', con: '', int: '', wis: '', cha: '' } : { str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 };
      if (p === 'species.option') {
        const sp = R.campSpecies(db, s.species.sheet);
        if (sp?.chooseVersion) { const vv = R.versionFor(db, sp, v); if (vv) s.species.version = vv; }
      }
      if (/\.asi\.mode$/.test(p)) { const base = p.replace(/\.mode$/, ''); const o = getPath(s, base); setPath(s, base, { mode: v }); }
    });
  }
}
function onInput(ev) {
  const t = ev.target;
  if (t.dataset.box) {
    const box = BOXES[t.dataset.box];
    let ln = wrapLines(t.value, box);
    const prev0 = getPath(st, t.dataset.path) || '';
    const added = t.value.length > prev0.length ? t.value.slice(t.selectionStart - (t.value.length - prev0.length), t.selectionStart) : '';
    const onlyMarks = /^[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]+$/.test(added);
    const long = added.length > 20 && ln.length > box.lines ? ln.length : 0; // a paste that does not fit
    if (ln.length > box.lines || (t._blocked && onlyMarks)) { // over the sheet box: undo the extra text
      t._blocked = true;
      const prev = prev0;
      const pos = Math.max(0, t.selectionStart - (t.value.length - prev.length));
      t.value = prev; t.setSelectionRange(pos, pos);
      t.classList.add('full'); setTimeout(() => t.classList.remove('full'), 400);
      ln = wrapLines(prev, box);
    }
    else if (added && !onlyMarks) t._blocked = false;
    setPath(st, t.dataset.path, t.value); save();
    $(`#cnt-${t.dataset.box}`).textContent = `บรรทัด ${ln.length}/${box.lines}${long ? ` · ข้อความที่วางรวมแล้วยาว ${long} บรรทัด เกินกล่อง จึงยังไม่ได้ใส่ ตัดให้สั้นลงแล้ววางใหม่` : ln.length >= box.lines ? ' (เต็มแล้ว)' : ''}`;
    $(`#cnt-${t.dataset.box}`).classList.toggle('warn', !!long);
    $(`#pv-${t.dataset.box}`).innerHTML = previewLines(ln, box);
    return;
  }
  if ((t.tagName === 'INPUT' && t.type === 'text') || t.tagName === 'TEXTAREA') {
    if (!t.dataset.path) return;
    setPath(st, t.dataset.path, t.value); save();
    render(true);
  }
}
