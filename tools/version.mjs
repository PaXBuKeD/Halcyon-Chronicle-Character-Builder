// Run before every push: node tools/version.mjs
// Gives every js/css/data file a new version number, so a browser never mixes old cached files with new ones.
import fs from 'node:fs';
const root = new URL('../', import.meta.url), u = new URL('index.html', root), s = fs.readFileSync(u, 'utf8'), n = +(/\?v=(\d+)/.exec(s)?.[1] || 0) + 1;
const files = fs.readdirSync(new URL('js/', root)).filter((f) => f.endsWith('.js') && f !== 'main.js').sort();
const map = `<script type="importmap">\n${JSON.stringify({ imports: Object.fromEntries(files.map((f) => [`./js/${f}`, `./js/${f}?v=${n}`])) }, null, 1)}\n</script>\n`;
fs.writeFileSync(u, s.replace(/<script type="importmap">[^]*?<\/script>\n/, '').replace(/css\/app\.css(\?v=\d+)?/, `css/app.css?v=${n}`).replace(/<script type="module" src="js\/main\.js(\?v=\d+)?"><\/script>/, `${map}<script type="module" src="js/main.js?v=${n}"></script>`));
console.log('version', n);
