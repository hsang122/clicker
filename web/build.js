// Builds the bookmarklet URL from autoclicker.js -> autoclicker.bookmarklet.txt
// Usage: node web/build.js
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, 'autoclicker.js'), 'utf8');
const code = src
  .replace(/\/\*[\s\S]*?\*\//g, '')         // strip block comments
  .split('\n').map(l => l.trim()).filter(Boolean)
  .join(' ');

new Function(code); // throws if the joined code is not valid JS

const url = 'javascript:' + encodeURIComponent(code).replace(/'/g, '%27');
fs.writeFileSync(path.join(__dirname, 'autoclicker.bookmarklet.txt'), url + '\n');
console.log(`bookmarklet: ${url.length} chars`);
