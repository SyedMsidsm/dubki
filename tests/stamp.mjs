// The phone app keeps its own files. It fetches new ones only when VERSION in sw.js changes.
//   npm run stamp     after changing anything in phone-app/
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const app = new URL('../phone-app/', import.meta.url);
export const sw = readFileSync(new URL('sw.js', app), 'utf8');
export const files = [...sw.match(/FILES = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
export const stamped = sw.match(/VERSION = '(.*?)'/)[1];

const all = createHash('sha256');
for (const file of files.filter((f) => f !== './')) {
  const data = readFileSync(new URL(file, app));
  // Git can change line ends, which is not a change to the app.
  all.update(/\.(png|woff2)$/.test(file) ? data : data.toString('utf8').replaceAll('\r\n', '\n'));
}
export const fresh = `dubki-${all.digest('hex').slice(0, 10)}`;

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(new URL('sw.js', app), sw.replace(`VERSION = '${stamped}'`, `VERSION = '${fresh}'`));
  console.log(fresh);
}
