// Applies one migration file to Postgres (Neon or Railway, server/sql.ts) in one transaction.
//   node --env-file=.env.local scripts/migrate.mjs db/migrations/002_community.sql
// The file must not have a `;` at the end of a line inside a statement (for example in a function body).
import { readFileSync } from 'node:fs';
import { closePools, connect } from '../server/sql.ts';

const [file] = process.argv.slice(2);
if (!file || !process.env.DATABASE_URL) {
  throw new Error(
    'Usage: DATABASE_URL=... node scripts/migrate.mjs <file.sql>',
  );
}

const statements = readFileSync(file, 'utf8')
  .split(/;[ \t]*$/m)
  .filter((part) => part.replace(/--.*$/gm, '').trim());

const sql = connect(process.env.DATABASE_URL);
try {
  await sql.transaction(statements.map((statement) => sql.query(statement)));
  console.log(`Applied ${file}: ${statements.length} statements.`);
} catch (error) {
  // Print only the message and the code: the error object can contain the host.
  console.error(`Failed ${file}: ${error.code ?? ''} ${error.message}`);
  process.exitCode = 1;
} finally {
  await closePools();
}
