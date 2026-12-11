# World Coffee Tour

Exploring the world through local cafés, roasters, and coffee culture. The Vercel app and CMS that replace the GitHub Pages site at worldcoffeetour.joegaudet.com.

## Run on Railway

The site can run on Railway: a Node server, Railway Postgres and a Railway bucket. The env chooses the stores, so the same code runs on Vercel until the cutover.

- **Database:** `DATABASE_URL` on a host of `neon.tech` uses the Neon HTTP driver. Any other URL uses `pg` (`server/sql.ts`).
- **Photos:** with `BUCKET` and the `AWS_*` settings, the photos go to the bucket (`server/bucket-files.ts`). Without them, the photos go to Vercel Blob. With only some of them, the server does not start, and its error names the missing settings. Instagram and the transcription get signed reads of the bucket, not the `/photos` redirect.
- **Server:** `server/node.ts`. Railway cannot build from GitHub, because `@veneer-ts/*` and Joinery are `link:` dependencies. `scripts/railway-deploy.sh` builds `dist-railway/` here and uploads it with `railway up`.
- **Crons:** two cron services run `cron.mjs`. It calls the cron route of the `web` service over the private network.

### Services

Railway does not take `railway.json` any more, so the settings are on the services (the dashboard or the API). The Dockerfile at the root of the upload builds the image of all three.

| Service          | Start command                       | Schedule (UTC) | Healthcheck | Restart      |
| ---------------- | ----------------------------------- | -------------- | ----------- | ------------ |
| `web`            | `node server/node.mjs`              | none           | `/health`   | `ON_FAILURE` |
| `cron-instagram` | `node cron.mjs /api/cron/instagram` | `0 15 * * *`   | none        | `NEVER`      |
| `cron-publish`   | `node cron.mjs /api/cron/publish`   | `*/15 * * * *` | none        | `NEVER`      |

Also make a Postgres service (`Postgres`) and a bucket (`photos`). The Postgres major version must be the same as Neon's, or newer.

### Variables

`web`:

| Name                                                                                      | Value                                                                        |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `PORT`                                                                                    | `8080`                                                                       |
| `DATABASE_URL`                                                                            | `${{Postgres.DATABASE_URL}}`                                                 |
| `SITE_URL`                                                                                | `https://worldcoffeetour.com` (the photo URLs use it)                        |
| `BUCKET`                                                                                  | `${{photos.BUCKET}}`                                                         |
| `AWS_ENDPOINT_URL`                                                                        | `${{photos.ENDPOINT}}`                                                       |
| `AWS_DEFAULT_REGION`                                                                      | `${{photos.REGION}}`                                                         |
| `AWS_ACCESS_KEY_ID`                                                                       | `${{photos.ACCESS_KEY_ID}}`                                                  |
| `AWS_SECRET_ACCESS_KEY`                                                                   | `${{photos.SECRET_ACCESS_KEY}}`                                              |
| `AWS_S3_FORCE_PATH_STYLE`                                                                 | `true` only if the Credentials tab of the bucket says to use path-style URLs |
| `STUDIO_PASSWORD`, `STUDIO_API_TOKEN`, `STUDIO_SESSION_SECRET`                            | the values on Vercel                                                         |
| `IP_HASH_SALT`, `CRON_SECRET`                                                             | the values on Vercel                                                         |
| `COMPOSIO_API_KEY`, `COMPOSIO_USER_ID`, `COMPOSIO_INSTAGRAM_ACCOUNT`, `INSTAGRAM_USER_ID` | the values on Vercel                                                         |
| `AI_GATEWAY_API_KEY`                                                                      | a key of the AI Gateway: Railway has no OIDC token of Vercel                 |
| `BENCHDOG_OTLP_URL`                                                                       | the value on Vercel                                                          |
| `BENCHDOG_ENVIRONMENT`                                                                    | `production` (on Vercel, `VERCEL_ENV` gave it)                               |

`cron-instagram` and `cron-publish`:

| Name              | Value                                                  |
| ----------------- | ------------------------------------------------------ |
| `CRON_TARGET_URL` | `http://${{web.RAILWAY_PRIVATE_DOMAIN}}:${{web.PORT}}` |
| `CRON_SECRET`     | `${{web.CRON_SECRET}}`                                 |

### Cutover

Do the steps in this order. Keep Vercel, Neon and Blob until step 7 is done.

1. Configure the project one time: the services with their settings, and the variables. Then link this checkout:

   ```sh
   railway link
   ```

2. Let the browser of the studio upload to the bucket. Use the bucket settings in `.env.railway.local` (not in git):

   ```sh
   set -a; . ./.env.railway.local; set +a
   aws s3api put-bucket-cors --endpoint-url "$AWS_ENDPOINT_URL" --bucket "$BUCKET" \
     --cors-configuration '{"CORSRules":[{"AllowedOrigins":["https://worldcoffeetour.com"],"AllowedMethods":["POST"],"AllowedHeaders":["*"],"MaxAgeSeconds":3600}]}'
   ```

3. Start the write freeze. Do not use the studio from now until step 7 is done.

   Stop the crons on Vercel first. If you do not, Vercel can publish a due "post later" draft from Neon, and Railway publishes it again from its copy. Put the value of `CRON_SECRET` in `.env.railway.local` for Railway. Then remove `CRON_SECRET` from Production on Vercel, and redeploy the production deployment. Without the secret, the cron routes answer 401 (`server/app.ts`). Make sure:

   ```sh
   curl -s -o /dev/null -w '%{http_code}\n' -H "authorization: Bearer $CRON_SECRET" https://worldcoffeetour.com/api/cron/publish
   # 401
   ```

   Then copy the database to an empty Railway Postgres. Use the public URL of Railway Postgres (`DATABASE_PUBLIC_URL`):

   ```sh
   SOURCE_DATABASE_URL='<Neon URL>' TARGET_DATABASE_URL='<Railway public URL>' \
     bash scripts/copy-neon-to-railway.sh
   ```

4. Copy the photos to the bucket and change their URLs in the Railway database. `.env.railway.local` has `DATABASE_URL` (the Railway public URL), `SITE_URL` and the bucket settings. Do a dry run first:

   ```sh
   node --env-file=.env.railway.local scripts/copy-blob-to-bucket.mjs --dry-run
   node --env-file=.env.railway.local scripts/copy-blob-to-bucket.mjs
   ```

   The script stops before it writes if the `/photos` route cannot serve a key. Then make sure that no Blob URL is left in any table. The count must be `0`:

   ```sh
   pg_dump --data-only "$DATABASE_URL" | grep -c 'blob.vercel-storage.com'
   ```

5. Deploy the three services:

   ```sh
   bash scripts/railway-deploy.sh
   ```

6. Check each old URL on the Railway domain. Each page must give 200, and each photo must give 302 then 200:

   ```sh
   RAILWAY=https://<web>.up.railway.app
   psql "$DATABASE_URL" -At -c "select slug from posts where status = 'published'" |
     while read -r slug; do echo "$(curl -s -o /dev/null -w '%{http_code}' "$RAILWAY/coffee/$slug/") /coffee/$slug/"; done | grep -v '^200'
   psql "$DATABASE_URL" -At -c "select coalesce(blob_url, source_url) from photos union select poster_url from photos where poster_url is not null union select blob_url from narrations" |
     grep '/photos/' | sed "s#^$SITE_URL#$RAILWAY#" |
     while read -r url; do echo "$(curl -sL -o /dev/null -w '%{http_code}' "$url") $url"; done | grep -v '^200'
   ```

   No output means that all the URLs are good. Also open `/`, `/about`, a city, a region, a trip and the studio.

7. Move the DNS. Add the domain to `web` with `railway domain worldcoffeetour.com --service web`, then change the DNS records to the values that Railway gives. The write freeze ends when the DNS points to Railway.
