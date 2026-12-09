// Builds the Build Output API folder of Vercel (.vercel/output), for `vercel deploy --prebuilt`:
//   static/              public/, app.css and the browser build of the islands (islands/)
//   functions/index.func the Hono server with the Ember renderer in one bundle
// The build runs here, not on Vercel, because @veneer-ts/* are local links until Veneer is on npm.
//
// `node scripts/build.mjs railway` builds .railway/ for `railway up` (scripts/railway-deploy.sh):
//   server/node.mjs  the Node server (server/node.ts) in one bundle, with no node_modules
//   static/          the same static files as above
//   cron.mjs         the cron services (scripts/cron.mjs)
//   Dockerfile, railway*.json  the image and the settings of each service (railway/)
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const railway = process.argv[2] === 'railway';
const out = '.vercel/output';
const func = join(out, 'functions', 'index.func');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'static'), { recursive: true });

const ssr = (entry, outDir) =>
  execFileSync(
    'npx',
    ['vite', 'build', '--ssr', entry, '--outDir', outDir, '--emptyOutDir'],
    { stdio: 'inherit' },
  );
if (!railway) ssr('server/vercel.ts', func);
execFileSync('npx', ['vite', 'build', '--config', 'vite.client.config.mjs'], {
  stdio: 'inherit',
});

cpSync('public', join(out, 'static'), { recursive: true });
cpSync('app/styles/app.css', join(out, 'static', 'app.css'));
// The stylesheet of the Scribe palette is in the package but not in its `exports`, so the build
// copies the file and the server links it (server/site.ts).
cpSync(
  'node_modules/@scribe-ts/palette/dist/palette.css',
  join(out, 'static', 'scribe-palette.css'),
);
// Joinery's style sheet, for the About page only (app/templates/about.gts links it).
cpSync(
  'node_modules/@ember-joinery/ember/dist/joinery.css',
  join(out, 'static', 'joinery.css'),
);

if (railway) {
  const dist = '.railway';
  rmSync(dist, { recursive: true, force: true });
  ssr('server/node.ts', join(dist, 'server'));
  cpSync(join(out, 'static'), join(dist, 'static'), { recursive: true });
  cpSync('scripts/cron.mjs', join(dist, 'cron.mjs'));
  for (const file of readdirSync('railway'))
    cpSync(join('railway', file), join(dist, file));
  writeFileSync(
    join(dist, 'package.json'),
    `${JSON.stringify({ private: true, type: 'module', engines: { node: '>= 24' } }, null, 2)}\n`,
  );
  console.log(`built ${dist}`);
} else {
  writeFileSync(
    join(func, '.vc-config.json'),
    `${JSON.stringify({ runtime: 'nodejs24.x', handler: 'vercel.mjs', launcherType: 'Nodejs', maxDuration: 300 }, null, 2)}\n`,
  );
  writeFileSync(join(func, 'package.json'), '{ "type": "module" }\n');
  writeFileSync(
    join(out, 'config.json'),
    `${JSON.stringify(
      {
        version: 3,
        routes: [{ handle: 'filesystem' }, { src: '^/(.*)$', dest: '/index' }],
        // The Instagram sync, each day at 15:00 UTC (server/ig-sync.ts). A prebuilt deploy reads
        // no vercel.json, so the cron is here.
        crons: [{ path: '/api/cron/instagram', schedule: '0 15 * * *' }],
        // "Post later" (server/studio-api.ts publishDue): every 15 minutes, the most that Hobby
        // allows. The route checks CRON_SECRET, as the Instagram one does.
        schedules: {
          'publish-later': {
            schedule: '*/15 * * * *',
            path: '/api/cron/publish',
            requestMethod: 'GET',
          },
        },
      },
      null,
      2,
    )}\n`,
  );
  console.log(`built ${out}`);
}
