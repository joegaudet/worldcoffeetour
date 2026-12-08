// Sends the secrets of .env.local to the Vercel project (production and preview), through stdin,
// so no value is in a command line or a log. Run: node scripts/push-env.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';

const NAMES = [
  'DATABASE_URL',
  'STUDIO_PASSWORD',
  'STUDIO_API_TOKEN',
  'IP_HASH_SALT',
  'STUDIO_SESSION_SECRET',
];
const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8')
    .split('\n')
    .map((line) => /^([A-Z_]+)="?(.*?)"?$/.exec(line))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);

for (const name of NAMES) {
  if (!env[name]) throw new Error(`${name} is missing in .env.local`);
  for (const target of ['production', 'preview']) {
    execFileSync(
      'vercel',
      [
        '-Q',
        `${homedir()}/.vercel-personal`,
        'env',
        'add',
        name,
        target,
        '--sensitive',
        '--force',
        '--yes',
      ],
      { input: env[name], stdio: ['pipe', 'ignore', 'inherit'] },
    );
    console.log(`${name} ${target}: set`);
  }
}
