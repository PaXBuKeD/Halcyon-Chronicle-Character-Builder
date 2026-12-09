// Reads the player's own cells (inventory, money, worn armor) from a sheet shared "Anyone with the link", without
// any Google permission: the same cells the sheet script hands the web when a character is opened from the Builder tab.
// Shape: { Inventory: { I3: 2, J3: 'Rope', … D12: 150 }, 'v2.1': { AC45: 'Leather', … } }

// The sheet's CSV export drops empty rows, so the inventory block is checked for its full 74 rows (row by row
// otherwise), and the single cells are read one by one.
const INV = { tab: 'Inventory', range: 'I3:U76', rows: 74 };
const ONE = [['Inventory', ['D3', 'D6', 'D12']], ['v2.1', [...Array.from({ length: 12 }, (_, i) => `AC${45 + i}`), ...Array.from({ length: 5 }, (_, i) => `R${32 + i}`)]]];

export function parseCsv(t) {
  const rows = []; let row = []; let f = ''; let q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows;
}
const col = (s) => [...s].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
const colName = (n) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
// numbers as the sheet shows them ("1,250") back to numbers; everything else stays text
const val = (v) => (/^-?[\d,]+(\.\d+)?$/.test(v.trim()) ? +v.replace(/,/g, '') : v);

// fills out[tab] from a CSV of `range` (first row = the range's first row)
export function cellsFromCsv(out, tab, range, csv) {
  const [, c1, r1] = range.match(/^([A-Z]+)(\d+)/);
  const rows = parseCsv(csv);
  out[tab] = out[tab] || {};
  rows.forEach((row, i) => row.forEach((v, j) => { if (String(v).trim() !== '') out[tab][colName(col(c1) + j) + (+r1 + i)] = val(String(v)); }));
  return out;
}

export async function readPlayerCells(id, fetchFn = fetch) {
  const get = async (tab, range) => {
    const r = await fetchFn(`https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&headers=0&sheet=${encodeURIComponent(tab)}&range=${range}`);
    const t = await r.text();
    if (!r.ok || /^\s*<(!doctype|html)/i.test(t)) throw new Error('not shared');
    return t;
  };
  const out = { Inventory: {}, 'v2.1': {} };
  const block = await get(INV.tab, INV.range);
  if (parseCsv(block).length === INV.rows) cellsFromCsv(out, INV.tab, INV.range, block);
  else {
    // some rows came back empty and were dropped: read each row on its own so every item keeps its row
    for (let r0 = 3; r0 <= 76; r0 += 12) {
      const rows = []; for (let r = r0; r <= Math.min(76, r0 + 11); r++) rows.push(r);
      const csvs = await Promise.all(rows.map((r) => get(INV.tab, `I${r}:U${r}`)));
      rows.forEach((r, i) => cellsFromCsv(out, INV.tab, `I${r}:U${r}`, csvs[i]));
    }
  }
  for (const [tab, cells] of ONE) {
    const csvs = await Promise.all(cells.map((a1) => get(tab, a1)));
    cells.forEach((a1, i) => cellsFromCsv(out, tab, a1, csvs[i]));
  }
  return out;
}
