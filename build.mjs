// Arma la carpeta www/ (la app web que va dentro del APK). Todo queda local: sin internet.
import { build } from 'esbuild';
import fs from 'node:fs';

const main = fs.readFileSync('src/main.js', 'utf8');
fs.writeFileSync('src/.entry.js', main);
fs.rmSync('www', { recursive: true, force: true });
fs.mkdirSync('www', { recursive: true });
await build({
  entryPoints: ['src/.entry.js'], bundle: true, minify: true, outfile: 'www/app.js',
  format: 'iife', target: ['chrome89'], loader: { '.woff2': 'file', '.woff': 'file' }, assetNames: 'fonts/[name]-[hash]',
});
const body = fs.readFileSync('src/body.html', 'utf8');
fs.writeFileSync('www/index.html', `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#00463c"><title>ContDólar</title>
<link rel="stylesheet" href="app.css"></head><body>${body}<script src="app.js"></script></body></html>`);
fs.rmSync('src/.entry.js');
console.log('www listo');
