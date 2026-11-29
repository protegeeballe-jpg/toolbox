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
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];

  if (relativePath === path.join('tools', 'translator.html')) {
    if (!html.includes('https://translate.google.com/')) {
      throw new Error('Translator must link to the official Google Translate website.');
    }
    if (!html.includes('rel="noopener noreferrer"') || !html.includes('target="_blank"')) {
      throw new Error('Translator external navigation must use a new tab with noopener noreferrer.');
    }
    if (!html.includes('id="acknowledgeDisclosure"') || !html.includes('type="checkbox"')) {
      throw new Error('Translator must keep a checkbox acknowledgement before external navigation.');
    }
    if (html.split('<textarea').length - 1 !== 1 || html.includes('translatedText') || html.includes('targetCount')) {
      throw new Error('Translator must use only one source text field; Google Translate displays the output.');
    }
    if (['copySourceBtn', 'copyResultBtn', 'clearBtn'].some((id) => html.includes(id))) {
      throw new Error('Translator must not add redundant copy or clear action buttons.');
    }
    if (/id=["'](?:copySourceBtn|copyResultBtn|clearBtn)["']/.test(html)) {
      throw new Error('Translator must not add redundant copy or clear action buttons.');
    }
    if (/api\.mymemory\.translated\.net|translate\.googleapis\.com/i.test(html)) {
      throw new Error('Translator must not use an unofficial translation endpoint or Google API.');
    }
    if (/<iframe[^>]+(?:translate\.google\.com|google\.com\/translate)/i.test(html)) {
      throw new Error('Do not embed Google Translate in an iframe.');
    }
  }

  for (let index = 0; index < scripts.length; index += 1) {
    const source = scripts[index][1].trim();
    if (!source) continue; // External script tags have no inline source.
    new vm.Script(source, { filename: relativePath + '#inline-script-' + (index + 1) });
    checked += 1;
  }
}

console.log('Parsed ' + checked + ' inline JavaScript block(s) across ' + htmlFiles.length + ' HTML file(s).');
