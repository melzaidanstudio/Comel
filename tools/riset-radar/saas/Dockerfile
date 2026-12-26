# Konteks build: tools/riset-radar (lihat docker-compose.yml). Versi image harus sama dengan versi playwright di package.json.
FROM mcr.microsoft.com/playwright:v1.63.0-noble
ENV NODE_ENV=production
WORKDIR /app/saas
COPY saas/package.json saas/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY manifest.json core.js reader.js content.js background.js README.md /app/
COPY saas/src ./src
COPY saas/public ./public
USER pwuser
EXPOSE 3000
CMD ["node", "src/web.mjs"]
