'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const htmlFiles = [
  'index.html',
  ...fs.readdirSync(path.join(root, 'tools'))
    .filter((name) => name.endsWith('.html'))
    .map((name) => path.join('tools', name))
];

let checked = 0;
for (const relativePath of htmlFiles) {
  const fullPath = path.join(root, relativePath);
  const html = fs.readFileSync(fullPath, 'utf8');
  const scripts = [...html.matchAll(/<script\\b[^>]*>([\\s\\S]*?)<\\/script>/gi)];

  for (let index = 0; index < scripts.length; index += 1) {
    const source = scripts[index][1].trim();
    if (!source) continue; // External script tags have no inline source.
    new vm.Script(source, { filename: relativePath + '#inline-script-' + (index + 1) });
    checked += 1;
  }
}

console.log('Parsed ' + checked + ' inline JavaScript block(s) across ' + htmlFiles.length + ' HTML file(s).');
