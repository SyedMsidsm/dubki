// Reads an export the way both apps do, for the Python tests:  node tests/read_export.mjs <zip, or the files of a folder>
import { openAsBlob } from 'node:fs';
import { basename } from 'node:path';
import { readExport } from '../laptop-app/web/export.js';

try {
  const files = await Promise.all(process.argv.slice(2).map(async (path) => new File([await openAsBlob(path)], basename(path))));
  process.stdout.write(JSON.stringify(await readExport(files)));
} catch (problem) {
  process.stdout.write(JSON.stringify({ problem: problem.message }));
}
