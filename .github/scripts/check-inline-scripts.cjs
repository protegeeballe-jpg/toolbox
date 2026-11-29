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

  if (relativePath === path.join('tools', 'youtube-mp3.html')) {
    if ((html.match(/<input\\b/gi) || []).length !== 1 ||
        (html.match(/<button\\b/gi) || []).length !== 1 ||
        /<textarea\\b|<select\\b|lamejs|history|metadata workstation/i.test(html)) {
      throw new Error('YouTube MP3 must keep its single URL field and single Convert button interface.');
    }
    if (!html.includes('/api/convert?') || !html.includes('new AbortController()') ||
        !html.includes('audio/mpeg') || !html.includes('response.status === 404')) {
      throw new Error('YouTube MP3 must retain server conversion, cancellation, MP3 validation, and actionable 404 handling.');
    }
  }

  if (relativePath === path.join('tools', 'db3-json.html')) {
    if (!html.includes('Invalid Bible record at row') ||
        !html.includes('convertedJson = \'\';') ||
        !html.includes('if (outputUrl) URL.revokeObjectURL(outputUrl)')) {
      throw new Error('Bible DB3 converter must validate records and clear stale downloadable output when the input changes.');
    }
  }

  if (relativePath === path.join('tools', 'transcriber.html')) {
    if (!html.includes('Preserve legitimate repetition and quiet speech') ||
        !html.includes('const totalMs = Math.round(clamped * 1000)') ||
        !html.includes('5 * 60 * 1000')) {
      throw new Error('Transcriber must preserve transcript fidelity, format SRT milliseconds safely, and bound model-load waiting.');
    }
    if (/Drop text Whisper invented over near-silence/.test(html)) {
      throw new Error('Transcriber must not silently discard quiet or repeated speech with heuristic suppression.');
    }
  }

  if (relativePath === path.join('tools', 'translator.html')) {
    if (!html.includes('Language direction swapped. Your source text stays unchanged.')) {
      throw new Error('Translator swap status must accurately describe the behavior.');
    }
  }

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
