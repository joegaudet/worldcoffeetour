# The image of the web service and the two cron services. Its context is dist-railway/, from
# `node scripts/build.mjs railway`: one server bundle and the static files, with no node_modules.
FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
COPY . .
CMD ["node", "server/node.mjs"]
