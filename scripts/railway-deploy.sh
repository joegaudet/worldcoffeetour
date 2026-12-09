#!/usr/bin/env bash
# Builds dist-railway/ here and uploads it to the Railway services with `railway up`. Railway cannot
# build the site from GitHub: @veneer-ts/* and Joinery are `link:` dependencies to checkouts
# next to this repo. The upload has only the build: one server bundle, static/, cron.mjs, the
# Dockerfile. It has no .env file and no node_modules. The settings are on the services.
#   bash scripts/railway-deploy.sh                  # web, cron-instagram and cron-publish
#   bash scripts/railway-deploy.sh web              # one service
# Before the first run: `railway link` to the project and the environment (README, Run on Railway).
set -euo pipefail
cd "$(dirname "$0")/.."

services=("$@")
(( ${#services[@]} )) || services=(web cron-instagram cron-publish)

node scripts/build.mjs railway
for service in "${services[@]}"; do
  echo "Deploying $service"
  # --no-gitignore: .gitignore names dist-railway/, and the upload is that folder.
  railway up dist-railway --path-as-root --no-gitignore --ci --service "$service"
done
