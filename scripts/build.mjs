// Builds the Build Output API folder of Vercel (.vercel/output), for `vercel deploy --prebuilt`:
//   static/              public/, app.css and the browser build of the islands (islands/)
//   functions/index.func the Hono server with the Ember renderer in one bundle
// The build runs here, not on Vercel, because @veneer-ts/* are local links until Veneer is on npm.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = '.vercel/output';
const func = join(out, 'functions', 'index.func');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'static'), { recursive: true });

execFileSync(
  'npx',
  [
    'vite',
    'build',
    '--ssr',
    'server/vercel.ts',
    '--outDir',
    func,
    '--emptyOutDir',
  ],
  { stdio: 'inherit' },
);
execFileSync('npx', ['vite', 'build', '--config', 'vite.client.config.mjs'], {
  stdio: 'inherit',
});
writeFileSync(
  join(func, '.vc-config.json'),
  `${JSON.stringify({ runtime: 'nodejs24.x', handler: 'vercel.mjs', launcherType: 'Nodejs', maxDuration: 300 }, null, 2)}\n`,
);
writeFileSync(join(func, 'package.json'), '{ "type": "module" }\n');

cpSync('public', join(out, 'static'), { recursive: true });
cpSync('app/styles/app.css', join(out, 'static', 'app.css'));
// The stylesheet of the Scribe palette is in the package but not in its `exports`, so the build
// copies the file and the server links it (server/vercel.ts).
cpSync(
  'node_modules/@scribe-ts/palette/dist/palette.css',
  join(out, 'static', 'scribe-palette.css'),
);
// Joinery's style sheet, for the About page only (app/templates/about.gts links it).
cpSync(
  'node_modules/@ember-joinery/ember/dist/joinery.css',
  join(out, 'static', 'joinery.css'),
);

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
