// Wrap text to fit the merged boxes on the campaign sheet (v2.1).
// Box widths: columns are 20 px; text cells have 3 px padding left and right.
export const BOXES = {
  traits: { px: 194, lines: 3, font: 'italic 8pt Georgia', cells: (i) => `AE${12 + i}` },
  ideals: { px: 194, lines: 3, font: 'italic 8pt Georgia', cells: (i) => `AE${16 + i}` },
  bonds: { px: 194, lines: 3, font: 'italic 8pt Georgia', cells: (i) => `AE${20 + i}` },
  flaws: { px: 194, lines: 3, font: 'italic 8pt Georgia', cells: (i) => `AE${24 + i}` },
  backstory: { px: 454, lines: 13, font: 'italic 8pt Georgia', cells: (i) => `R${165 + i}` },
};
const SAFETY = 0.94; // Thai text falls back to another font on the sheet; keep a margin
let ctx;
function width(text, font) {
  ctx = ctx || document.createElement('canvas').getContext('2d');
  ctx.font = `${font}, "Noto Sans Thai", Tahoma, sans-serif`;
  return ctx.measureText(text).width;
}
const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
const graph = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'grapheme' }) : null;
const words = (s) => (seg ? [...seg.segment(s)].map((x) => x.segment) : s.split(/(\s+)/));
const chars = (s) => (graph ? [...graph.segment(s)].map((x) => x.segment) : [...s]);

export function wrapLines(text, box) {
  const max = box.px * SAFETY;
  const out = [];
  for (const para of String(text || '').replace(/\r/g, '').split('\n')) {
    let line = '';
    for (const w of words(para)) {
      if (width(line + w, box.font) <= max) { line += w; continue; }
      if (line.trim()) out.push(line.trimEnd());
      line = '';
      let piece = w.replace(/^\s+/, '');
      while (width(piece, box.font) > max) { // a single word longer than the box: cut by character
        let cut = '';
        for (const c of chars(piece)) { if (width(cut + c, box.font) > max) break; cut += c; }
        if (!cut) cut = chars(piece)[0];
        out.push(cut); piece = piece.slice(cut.length);
      }
      line = piece;
    }
    out.push(line.trimEnd());
  }
  while (out.length && out[out.length - 1] === '') out.pop();
  return out;
}
