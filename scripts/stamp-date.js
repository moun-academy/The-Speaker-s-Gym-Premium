// Sets "Last updated" (shown on the home page and in Settings) to today's date.
// Run before pushing an update: npm run stamp
import { readFileSync, writeFileSync } from 'fs';

const file = new URL('../index.html', import.meta.url);
const today = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
const html = readFileSync(file, 'utf8');
const pattern = /const LAST_UPDATED = '[^']*';/;
if (!pattern.test(html)) throw new Error('LAST_UPDATED not found in index.html');
writeFileSync(file, html.replace(pattern, `const LAST_UPDATED = '${today}';`));
console.log(`Last updated: ${today}`);
