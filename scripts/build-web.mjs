// Baut die Oberfläche als eine einzige HTML-Datei (dist/enhsim.html): Worker und App inline.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

// useDefineForClassFields: Klassenfelder als einfache Zuweisung. Mit defineProperty (Standard bei es2020) legt Chrome Objekte
// mit vielen Feldern wie Fight als langsame Tabelle an, die Sim rechnet dann doppelt so lange.
const common = {
  bundle: true, write: false, format: 'iife', target: 'es2020', minify: true, legalComments: 'none',
  tsconfigRaw: { compilerOptions: { useDefineForClassFields: false } },
};
const worker = await build({ ...common, entryPoints: ['src/web/worker.ts'] });
const app = await build({
  ...common,
  entryPoints: ['src/web/main.ts'],
  define: { __WORKER_SRC__: JSON.stringify(worker.outputFiles[0].text) },
});
const js = app.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const icons = readFileSync('web/icons.jpg').toString('base64');
const html = readFileSync('web/index.html', 'utf8')
  .replace('/*__ICONS__*/', () => `:root{--icons:url(data:image/jpeg;base64,${icons})}`)
  .replace('/*__SCRIPT__*/', () => js);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/enhsim.html', html);
console.log(`dist/enhsim.html ${(html.length / 1024).toFixed(0)} KB`);
