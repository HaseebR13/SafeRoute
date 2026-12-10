import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const out = '../backend/wwwroot';
await build({
  entryPoints: ['src/main.jsx'],
  bundle: true,
  target: 'es2022',
  minify: true,
  legalComments: 'eof',
  loader: { '.png': 'dataurl' },
  outfile: out + '/console.js',
  define: { 'process.env.NODE_ENV': '"production"' },
});
const cli = require('@tailwindcss/cli/package.json');
execFileSync(
  process.execPath,
  [
    resolve(dirname(require.resolve('@tailwindcss/cli/package.json')), cli.bin.tailwindcss),
    '-i',
    'public/style.css',
    '-o',
    out + '/style.css',
    '--minify',
  ],
  { stdio: 'inherit' },
);
copyFileSync('public/index.html', out + '/index.html');
copyFileSync(
  require.resolve('@fontsource-variable/inter/files/inter-latin-wght-normal.woff2'),
  out + '/inter-latin.woff2',
);
