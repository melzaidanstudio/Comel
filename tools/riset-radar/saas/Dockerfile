# Konteks build: tools/riset-radar (lihat docker-compose.yml).
FROM node:22-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app/saas
COPY saas/package.json saas/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY manifest.json core.js reader.js content.js background.js README.md /app/
COPY saas/src ./src
COPY saas/public ./public
USER node
EXPOSE 3000
CMD ["node", "src/web.mjs"]
