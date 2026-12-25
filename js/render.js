// Turns 5eTools "entries" into simple HTML for reading inside the builder.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// where a tag keeps its display text: the third part for most, elsewhere for these ({@classFeature Rage|Barbarian|XPHB|1|XPHB|rage}); -1 = always the first part
const SHOW = { classFeature: 5, subclassFeature: 7, deity: 3, card: 3, quickref: 4, subclass: 4, adventure: -1, book: -1, link: -1, color: -1, style: -1, '5etools': -1 };
const label = (tag, p) => p[SHOW[tag] ?? 2] || p[0];

export function renderTags(str) {
  let s = esc(statTags(String(str ?? '')));
  // {@tag text|source|display}
  for (let i = 0; i < 4 && s.includes('{@'); i++) {
    s = s.replace(/\{@(\w+)\s([^{}]*?)\}/g, (_, tag, body) => {
      const parts = body.split('|');
      switch (tag) {
        case 'b': case 'bold': return `<b>${parts[0]}</b>`;
        case 'i': case 'italic': return `<i>${parts[0]}</i>`;
        case 'dice': case 'damage': case 'd20': case 'hit': case 'scaledice': case 'scaledamage':
          return `<span class="dice">${parts[tag.startsWith('scale') ? 2 : 1] || parts[0]}</span>`;
        case 'dc': return `DC ${parts[0]}`;
        case 'chance': return parts[1] || `${parts[0]} percent`;
        case 'filter': return parts[0];
        case 'note': return `<i>${parts[0]}</i>`;
        default: return `<span class="ref">${label(tag, parts)}</span>`;
      }
    });
  }
  return s;
}

export function renderEntries(entries, depth = 0) {
  if (entries == null) return '';
  if (!Array.isArray(entries)) entries = [entries];
  return entries.map((e) => renderEntry(e, depth)).join('');
}

function renderEntry(e, depth) {
  if (typeof e === 'string') return `<p>${renderTags(e)}</p>`;
  if (typeof e !== 'object' || !e) return '';
  switch (e.type) {
    case 'list':
      return `<ul>${(e.items || []).map((it) => `<li>${typeof it === 'string' ? renderTags(it) : renderEntry(it, depth + 1)}</li>`).join('')}</ul>`;
    case 'item':
      return `<p><b>${renderTags(e.name || '')}</b> ${e.entry ? renderTags(e.entry) : renderEntries(e.entries, depth + 1).replace(/^<p>|<\/p>$/g, '')}</p>`;
    case 'table':
      return `<table class="tbl">${e.caption ? `<caption>${renderTags(e.caption)}</caption>` : ''}
        <tr>${(e.colLabels || []).map((c) => `<th>${renderTags(c)}</th>`).join('')}</tr>
        ${(e.rows || []).map((r) => `<tr>${(r.row || r).map((c) => `<td>${typeof c === 'object' ? renderTags(c.roll ? (c.roll.exact ?? `${c.roll.min}-${c.roll.max}`) : JSON.stringify(c)) : renderTags(c)}</td>`).join('')}</tr>`).join('')}</table>`;
    case 'inset': case 'insetReadaloud': case 'quote':
      return `<div class="inset">${e.name ? `<b>${renderTags(e.name)}</b>` : ''}${renderEntries(e.entries, depth + 1)}</div>`;
    case 'refClassFeature': case 'refSubclassFeature': case 'refOptionalfeature':
      return `<p class="muted">→ ${renderTags((e.classFeature || e.subclassFeature || e.optionalfeature || '').split('|')[0])}</p>`;
    case 'options':
      return `<div class="opts">${renderEntries(e.entries, depth + 1)}</div>`;
    case 'abilityDc': return `<p><b>Spell save DC</b> = 8 + Proficiency Bonus + ${e.attributes?.join('/')} modifier</p>`;
    case 'abilityAttackMod': return `<p><b>Spell attack modifier</b> = Proficiency Bonus + ${e.attributes?.join('/')} modifier</p>`;
    default:
      if (e.entries) {
        const h = e.name ? `<p class="h${Math.min(depth + 3, 5)}"><b>${renderTags(e.name)}</b></p>` : '';
        return h + renderEntries(e.entries, depth + 1);
      }
      if (e.entry) return `<p>${renderTags(e.entry)}</p>`;
      return '';
  }
}

export { esc };

// Plain-text version for Google Sheet notes: {@tag Name|SRC} -> [Name](https://5e.tools/page.html#name_src)
const PAGES = { spell: 'spells', creature: 'bestiary', item: 'items', variantrule: 'variantrules', action: 'actions', condition: 'conditionsdiseases', status: 'conditionsdiseases', disease: 'conditionsdiseases', sense: 'senses', skill: 'skills', feat: 'feats', class: 'classes', race: 'races', background: 'backgrounds', optfeature: 'optionalfeatures', hazard: 'trapshazards', deity: 'deities', language: 'languages', table: 'tables' };
const DEF_SRC = { creature: 'xmm', item: 'xphb', spell: 'xphb', variantrule: 'xphb', action: 'xphb', condition: 'xphb', status: 'xphb', sense: 'xphb', skill: 'xphb', feat: 'xphb' };
const ATKR = { m: 'Melee Attack Roll:', r: 'Ranged Attack Roll:', 'm,r': 'Melee or Ranged Attack Roll:', 'r,m': 'Melee or Ranged Attack Roll:' };
const ABILN = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
// stat block tags (creatures): {@h}, {@atkr m}, {@hit 4}, {@actSave dex}, {@recharge 5} ...
function statTags(s) {
  return s.replace(/\{@h\}/g, 'Hit: ').replace(/\{@m\}/g, 'Miss: ').replace(/\{@hom\}/g, 'Hit or Miss: ')
    .replace(/\{@actSaveFail\}/g, 'Failure:').replace(/\{@actSaveSuccess\}/g, 'Success:').replace(/\{@actSaveSuccessOrFail\}/g, 'Failure or Success:')
    .replace(/\{@actTrigger\}/g, 'Trigger:').replace(/\{@actResponse\}/g, 'Response:').replace(/\{@recharge\}/g, '(Recharge 6)')
    .replace(/\{@recharge (\d)\}/g, (_, n) => `(Recharge ${n}–6)`)
    .replace(/\{@atkr? ([^}]*)\}/g, (_, t) => ATKR[t.replace(/\s/g, '')] || 'Attack Roll:')
    .replace(/\{@actSave (\w+)\}/g, (_, a) => `${ABILN[a] || a} Saving Throw:`)
    .replace(/\{@hit (-?\d+)[^}]*\}/g, (_, n) => (+n >= 0 ? '+' : '') + n);
}
export function tagsToText(str, base = 'https://5e.tools/') {
  let s = statTags(String(str ?? ''));
  for (let i = 0; i < 4 && s.includes('{@'); i++) {
    s = s.replace(/\{@(\w+)\s([^{}]*?)\}/g, (_, tag, body) => {
      const p = body.split('|');
      if (['b', 'bold', 'i', 'italic', 'note', 'filter'].includes(tag)) return p[0];
      if (['dice', 'damage', 'd20', 'hit'].includes(tag)) return p[1] || p[0];
      if (tag === 'chance') return p[1] || `${p[0]} percent`;
      if (tag.startsWith('scale')) return p[2] || p[0];
      if (tag === 'dc') return `DC ${p[0]}`;
      return label(tag, p); // name only, no links
    });
  }
  return s;
}
export function entriesToText(entries) {
  const out = [];
  const walk = (e) => {
    if (e == null) return;
    if (typeof e === 'string') { out.push(tagsToText(e)); return; }
    if (Array.isArray(e)) { e.forEach(walk); return; }
    if (e.type === 'list') {
      const dot = e.style === 'list-hang-notitle' ? '' : '• ';
      (e.items || []).forEach((it) => { if (typeof it === 'string') out.push(dot + tagsToText(it)); else if (it.type === 'item') out.push(`${dot}${it.name ? tagsToText(it.name) + ' ' : ''}${tagsToText(it.entry || (it.entries || []).filter((x) => typeof x === 'string').join(' '))}`); else walk(it); });
      return;
    }
    if (e.type === 'table') { if (e.caption) out.push(tagsToText(e.caption)); out.push((e.colLabels || []).map(tagsToText).join(' | ')); (e.rows || []).forEach((r) => out.push((r.row || r).map((c) => (typeof c === 'object' ? (c.roll ? (c.roll.exact ?? `${c.roll.min}-${c.roll.max}`) : '') : tagsToText(c))).join(' | '))); return; }
    if (e.entries) {
      const first = e.entries[0];
      if (e.name && typeof first === 'string') { out.push(`${tagsToText(e.name)}. ${tagsToText(first)}`); e.entries.slice(1).forEach(walk); }
      else { if (e.name) out.push(tagsToText(e.name)); e.entries.forEach(walk); }
      return;
    }
    if (e.entry) out.push(tagsToText(e.entry));
    const ref = e.optionalfeature || e.classFeature || e.subclassFeature;
    if (ref) out.push('• ' + ref.split('|')[0]);
  };
  walk(entries);
  return out.join('\n\n');
}
