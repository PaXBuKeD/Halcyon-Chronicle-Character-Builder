// The characters a player is still making, each under its own key in this browser (localStorage).
// Which one is open is kept per browser tab, so two tabs can work on two characters.
const PRE = 'halcyon-draft:', OLD = 'halcyon-builder-character', LAST = 'halcyon-draft-last', CUR = 'halcyon-draft-open';
const read = (k) => { try { const o = JSON.parse(localStorage.getItem(k)); return o && typeof o === 'object' ? o : null; } catch { return null; } };
const tabStore = (f) => { try { return f(sessionStorage); } catch { return null; } };
let cur = '';

/** newest first: [{ id, at, st }] */
export function list() {
  const out = [];
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (!k.startsWith(PRE)) continue; const o = read(k); if (Array.isArray(o?.st?.levels)) out.push({ id: k.slice(PRE.length), at: o.at || 0, st: o.st }); } } catch { /* no storage */ }
  return out.sort((a, b) => b.at - a.at);
}
export const load = (id) => read(PRE + id)?.st || null;
export const current = () => cur;
/** the id of the draft a localStorage key holds, or '' */
export const idOf = (k) => (String(k || '').startsWith(PRE) ? k.slice(PRE.length) : '');
/** '' = a new character that has no place yet (it gets one at the first save) */
export function open(id) { cur = id; tabStore((s) => s.setItem(CUR, id || 'new')); if (id) { try { localStorage.setItem(LAST, id); } catch { /* full or off */ } } }
/** false = this browser would not store it */
export function put(st) {
  const id = cur || Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
  try { localStorage.setItem(PRE + id, JSON.stringify({ at: Date.now(), st })); } catch { return false; }
  if (id !== cur) open(id);
  return true;
}
export function remove(id) { try { localStorage.removeItem(PRE + id); } catch { /* no storage */ } if (id === cur) { cur = ''; tabStore((x) => x.removeItem(CUR)); } }

/** At page load. → the draft to show, or null (several to choose from, or none). blank: this tab was on an empty new character */
export function init() {
  const old = read(OLD); // the single draft kept before 25 Dec 2026
  if (old) { if (!(old.levels?.length || old.name || old.species?.sheet || old.background?.sheet) || put(old)) { try { localStorage.removeItem(OLD); } catch { /* no storage */ } } }
  const seen = tabStore((s) => s.getItem(CUR)), all = list();
  if (seen === 'new' && !cur) return { st: null, blank: true };
  const id = [cur, seen].find((x) => x && all.some((d) => d.id === x)) || (all.length === 1 ? all[0].id : '');
  if (!id) return { st: null, blank: false };
  open(id); return { st: load(id), blank: false };
}
