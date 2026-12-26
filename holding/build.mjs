import { copyFile, mkdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = dirname(fileURLToPath(import.meta.url));
const project = resolve(source, '..');
const output = join(project, 'holding-dist');
const siteFiles = ['index.html', 'holding.css', 'holding.js', 'sitemap.xml', 'llms.txt'];
const sharedFiles = [
  'assets/advn-digital-logo.svg',
  'assets/fonts/hanken-grotesk-latin.woff2',
  'assets/fonts/OFL.txt',
  'assets/hero/flower-poster-transparent.webp',
  'assets/hero/flower-transparent.webm',
  'favicon.svg',
  'robots.txt'
];

async function copyToOutput(from, file, destination = file) {
  const target = join(output, destination);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(join(from, file), target);
}

// Rebuild only the generated public directory so no old site files are served.
await rm(output, { recursive: true, force: true });
await Promise.all([
  ...siteFiles.map(file => copyToOutput(source, file)),
  ...sharedFiles.map(file => copyToOutput(join(project, 'dist'), file)),
  copyToOutput(source, 'index.html', '404.html')
]);

console.log('ADVN holding page ready in holding-dist.');
