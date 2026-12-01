FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev && rm -rf .next/cache

FROM node:24-alpine
# The worker makes backups with the database's own tools.
RUN apk add --no-cache postgresql17-client tini && mkdir -p /data/backups && chown node:node /data/backups
WORKDIR /app
ENV NODE_ENV=production BACKUP_DIR=/data/backups
COPY --from=build --chown=node:node /app ./
USER node
EXPOSE 3000
ENTRYPOINT ["tini", "--"]
CMD ["npx", "next", "start", "--hostname", "0.0.0.0", "--port", "3000"]
