// Turns 5eTools "entries" into simple HTML for reading inside the builder.
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function renderTags(str) {
  let s = esc(str);
  // {@tag text|source|display}
  for (let i = 0; i < 4 && s.includes('{@'); i++) {
    s = s.replace(/\{@(\w+)\s([^{}]*?)\}/g, (_, tag, body) => {
      const parts = body.split('|');
      switch (tag) {
        case 'b': case 'bold': return `<b>${parts[0]}</b>`;
        case 'i': case 'italic': return `<i>${parts[0]}</i>`;
        case 'dice': case 'damage': case 'd20': case 'hit': case 'chance': case 'scaledice': case 'scaledamage':
          return `<span class="dice">${parts[tag.startsWith('scale') ? 2 : 1] || parts[0]}</span>`;
        case 'dc': return `DC ${parts[0]}`;
        case 'filter': return parts[0];
        case 'note': return `<i>${parts[0]}</i>`;
        default: return `<span class="ref">${parts[2] || parts[0]}</span>`;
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
