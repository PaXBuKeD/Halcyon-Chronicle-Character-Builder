// Log in with Discord and let Tally (the halcyon-desk Worker) fill the character into the player's own copy of GSheet 2.1.
// The session is shared with Halcyon Desk (same site, localStorage hd_token): logged in there = logged in here.
import { CONFIG } from './config.js';

const API = CONFIG.tallyApi;
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* no storage */ } }, del(k) { try { localStorage.removeItem(k); } catch { /* no storage */ } } };
const MSG = {
  login: 'หมดเวลาเข้าสู่ระบบ กดเข้าสู่ระบบด้วย Discord อีกครั้ง', bad_link: 'ลิงก์ Google Sheets ไม่ถูกต้อง คัดลอกจากแถบที่อยู่ของ Sheet ที่ทำสำเนาไว้',
  is_template: 'ลิงก์นี้เป็น Sheet ต้นฉบับ ให้ใช้ลิงก์ของสำเนาที่คุณทำไว้', no_name: 'ตั้งชื่อตัวละครก่อน (ขั้นแรก)', in_use: 'Sheet นี้เป็นของตัวละครที่อยู่ในทะเบียนแล้ว ให้ทำสำเนาใหม่',
  not_editor: 'Tally ยังแก้ Sheet นี้ไม่ได้ ตรวจว่าแชร์ให้อีเมลของ Tally เป็น Editor แล้ว', not_21: 'ไฟล์นี้ไม่ใช่ GSheet 2.1 ของแคมเปญ ให้ทำสำเนาจากปุ่มในข้อ 1',
  not_blank: 'Sheet นี้มีข้อมูลอยู่แล้ว จึงไม่กรอกทับ ให้ทำสำเนาใหม่', google_busy: 'มีคนใช้พร้อมกันเยอะ รอ 1 นาทีแล้วลองใหม่', bad_cells: 'มีข้อมูลที่ลง Sheet ไม่ได้ แจ้ง DM พร้อมไฟล์ .json', too_big: 'ข้อมูลตัวละครใหญ่เกินไป แจ้ง DM พร้อมไฟล์ .json',
  network: 'เชื่อมต่อ Tally ไม่ได้ เปิด Sheet ดูก่อนกดซ้ำ เพราะอาจกรอกไปแล้ว',
};
export const tally = { me: null, bot: '', busy: false, err: '', done: null, checked: false };

async function call(method, path, body) {
  let r; let j; const t = store.get('hd_token');
  try { r = await fetch(API + path, { method, headers: { ...(t ? { Authorization: `Bearer ${t}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }); j = await r.json(); } catch { throw Object.assign(new Error(MSG.network), { code: 'network' }); }
  if (!r.ok) { if (j.error === 'login') { store.del('hd_token'); tally.me = null; } throw Object.assign(new Error(MSG[j.error] || 'Tally กรอกไม่สำเร็จ ลองใหม่อีกครั้ง หรือใช้ไฟล์ .json ด้านล่าง'), { code: j.error }); }
  return j;
}

/** The login comes back with #token=…&n=… ; returns true when the page was just opened by it */
export function takeLogin() {
  const q = new URLSearchParams(location.hash.slice(1)); const token = q.get('token'); const err = q.get('err');
  if (!err && !(token && q.get('n'))) return false;
  let n = ''; try { n = sessionStorage.getItem('hd_n'); sessionStorage.removeItem('hd_n'); } catch { /* no storage */ }
  history.replaceState(null, '', location.pathname + location.search);
  if (token && n && q.get('n') === n) store.set('hd_token', token);
  else tally.err = { not_member: 'บัญชี Discord นี้ยังไม่ได้อยู่ในเซิร์ฟเวอร์ Halcyon', cancel: 'ยกเลิกการเข้าสู่ระบบแล้ว' }[err] || 'เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง';
  return true;
}
export async function whoami() {
  if (API && store.get('hd_token')) { try { const r = await call('GET', '/me'); tally.me = r.user; tally.bot = r.bot; if (!r.user) store.del('hd_token'); } catch { /* the page works without Tally */ } }
  tally.checked = true; return tally.me;
}
export function login() {
  const n = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
  try { sessionStorage.setItem('hd_n', n); } catch { /* no storage */ }
  location.href = `${API}/auth/login?to=builder&n=${n}`;
}
export function logout() { store.del('hd_token'); tally.me = null; tally.done = null; tally.err = ''; }

/** 2.1 payload → the cells Tally writes */
export function changesOf(p) {
  const out = [];
  for (const [tab, cells] of Object.entries(p.cells)) for (const [a, v] of Object.entries(cells || {})) {
    if (v === undefined || v === null || v === '' || (tab === 'v2.1' && a === 'AQ4')) continue;
    const feat = tab === 'v2.1' && /^(C|P|AC)(59|6\d|7\d|8[0-4])$/.test(a); const style = p.styles?.[tab]?.[a]; const note = p.notes?.[tab]?.[a];
    out.push({ cell: `${tab}!${a}`, from: null, to: typeof v === 'number' ? v : typeof v === 'boolean' ? +v : String(v).slice(0, 500), ...(note ? { note: String(note).slice(0, 20000) } : {}), ...(style === 'always' ? { fill: 'grey' } : {}), ...(feat ? { head: style === 'header' } : {}) });
  }
  return out;
}
export const fill = (link, payload, again) => call('POST', '/new', { link, changes: changesOf(payload), ...(again ? { again: true } : {}) });

const btn = (label, action, cls = '') => `<button type="button" class="${cls}" data-action="${action}"${tally.busy ? ' disabled' : ''}>${label}</button>`;
export const headHtml = () => (!API ? '' : tally.me ? `<span>${esc(tally.me.name)}</span> ${btn('ออกจากระบบ', 'tallyLogout')}` : tally.checked ? btn('เข้าสู่ระบบด้วย Discord', 'tallyLogin') : '');
/** Card on the export page. url = the sheet link the player pasted last, name = the character's name */
export function cardHtml(url, name, copyUrl) {
  const err = tally.err ? `<p class="bad" role="alert">${esc(tally.err)}</p>` : '';
  if (!tally.me) return `<div class="card"><h3>📄 ให้ Tally ทำ Sheet ให้ <span class="tag">Beta</span></h3><p>เข้าสู่ระบบด้วย Discord แล้ว Tally จะกรอกตัวละครลง Google Sheet ของคุณ ไม่ต้องใช้ไฟล์ .json และไม่ต้องให้สิทธิ์สคริปต์</p>${err}<p>${btn('เข้าสู่ระบบด้วย Discord', 'tallyLogin', 'primary')} <span class="muted">ตัวละครที่ทำค้างไว้ไม่หาย</span></p></div>`;
  const d = tally.done;
  const done = d ? `<div class="note" role="status"><p class="ok"><b>✔ Tally กรอก ${esc(d.sheet?.name || name)} ลง Sheet แล้ว</b>${d.sheet ? ` · ${esc(d.sheet.cls)} · HP ${esc(d.sheet.hp)} · AC ${esc(d.sheet.ac)}` : ''}</p>
    ${d.open === false ? '<p class="warn">ยังเปิดดูด้วยลิงก์ไม่ได้: ใน Sheet กด Share แล้วตั้ง General access เป็น <b>Anyone with the link (Viewer)</b> ไม่อย่างนั้น DM และ Avrae จะเปิดไม่ได้</p>' : ''}
    <p><a class="btnlink" href="${esc(d.link)}" target="_blank" rel="noopener">เปิด Sheet</a> ${btn('📋 คัดลอกข้อความสำหรับ Ticket', 'tallyCopy', 'primary')}</p>
    <ol class="howto"><li>ตรวจ Sheet อีกรอบ แล้วเปิด Ticket ใน #character-registry วางข้อความที่คัดลอกไว้ พร้อมประวัติของตัวละคร</li><li>พิมพ์ <code>!import ${esc(d.link)}</code> ใน Discord ให้ Avrae รู้จักตัวละคร</li></ol><p class="muted">ถ้ารูปตกแต่งใน Sheet ไม่ขึ้นหรือขึ้นเป็น #REF! เปิด Sheet ในคอมพิวเตอร์แล้วกด Allow access ที่แถบด้านบน 1 ครั้ง</p></div>` : '';
  return `<div class="card"><h3>📄 ให้ Tally ทำ Sheet ให้ <span class="tag">Beta</span></h3>
    <ol class="howto">
      <li><a class="btnlink" href="${esc(copyUrl)}" target="_blank" rel="noopener">📄 ทำสำเนา Halcyon Chronicle GSheet 2.1</a> <span class="muted">Sheet จะอยู่ใน Google Drive ของคุณ</span></li>
      <li>ในสำเนานั้นกด <b>Share</b> มุมขวาบน แล้วทำสองอย่าง
        <ul><li>เพิ่มอีเมลของ Tally เป็น <b>Editor</b> และเอาติ๊ก Notify people ออก<br><code>${esc(tally.bot)}</code> ${btn('คัดลอกอีเมล', 'tallyBot')}</li>
        <li>ตั้ง General access เป็น <b>Anyone with the link (Viewer)</b> ให้ DM และ Avrae เปิดได้</li></ul></li>
      <li><label>วางลิงก์ Sheet ของคุณ <input type="url" id="tallylink" value="${esc(url || '')}" placeholder="https://docs.google.com/spreadsheets/d/..."></label></li>
    </ol>${err}
    <p>${btn(tally.busy ? 'กำลังกรอก…' : d ? '🔄 กรอกอีกครั้งด้วยข้อมูลล่าสุด' : '📄 ให้ Tally กรอก Sheet', 'tallyFill', 'primary')}</p>${done}
    <p class="muted">Tally เห็นเฉพาะไฟล์ที่คุณแชร์ให้ ไม่เห็นไฟล์อื่นใน Google Drive ถ้า DM ขอให้แก้ แก้ในเว็บนี้แล้วกดกรอกลง Sheet เดิมได้จนกว่าตัวละครจะผ่านการตรวจ / Beta ใช้ได้แต่อาจมี Bug ถ้าพบ Bug <a href="${esc(CONFIG.links.bugs)}" target="_blank" rel="noopener">รายงานได้เสมอ</a></p></div>`;
}
