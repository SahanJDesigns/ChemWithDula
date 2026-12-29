import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as prettier from 'prettier';
import { format as formatSql } from 'sql-formatter';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check');
const excluded = new Set([
  '.git',
  '.next',
  '.next-dev',
  '.cache',
  '.netlify',
  '.vercel',
  '.turbo',
  '.neon',
  'node_modules',
  'database-backups',
  'build',
  'dist',
  'out',
  'coverage',
]);

async function* projectFiles(directory = root) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const file = path.join(directory, entry.name);
    const relative = path.relative(root, file).split(path.sep).join('/');
    if (entry.isDirectory()) {
      if (!excluded.has(entry.name) && relative !== 'public/uploads') yield* projectFiles(file);
    } else if (entry.isFile()) {
      yield { file, relative };
    }
  }
}

let inspected = 0;
const changed = [];
for await (const { file, relative } of projectFiles()) {
  const info = await prettier.getFileInfo(file, {
    ignorePath: [path.join(root, '.gitignore'), path.join(root, '.prettierignore')],
  });
  if (info.ignored) continue;
  const isSql = path.extname(file).toLowerCase() === '.sql';
  if (!info.inferredParser && !isSql) continue;
  const original = await fs.readFile(file, 'utf8');
  const formatted = isSql
    ? `${formatSql(original, {
        language: 'postgresql',
        tabWidth: 2,
        keywordCase: 'upper',
        linesBetweenQueries: 1,
      }).trimEnd()}\n`
    : await prettier.format(original, {
        ...(await prettier.resolveConfig(file)),
        filepath: file,
      });
  inspected++;
  if (original === formatted) continue;
  changed.push(relative);
  if (!check) await fs.writeFile(file, formatted);
}

if (check && changed.length) {
  console.error(`${changed.length} of ${inspected} files need formatting:`);
  for (const file of changed) console.error(`  ${file}`);
  process.exitCode = 1;
} else {
  console.log(
    check
      ? `All ${inspected} source, configuration, documentation, and SQL files are formatted.`
      : `Formatted ${changed.length} of ${inspected} files.`
  );
}
