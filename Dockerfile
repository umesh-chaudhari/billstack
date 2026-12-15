# syntax=docker/dockerfile:1

# =========================================
# Stage 1: Common runtime environment
# =========================================

FROM node:24-bookworm-slim AS base

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
       openssl \
       ca-certificates \
    && rm -rf /var/lib/apt/lists/*


# =========================================
# Stage 2: Build application
# =========================================

FROM base AS build

COPY package.json package-lock.json ./

COPY prisma ./prisma

COPY prisma.config.ts ./

RUN DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build \
    npm ci --include=dev

COPY . .

RUN DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build \
    ./node_modules/.bin/prisma generate

RUN npm run build

RUN mkdir -p public


# =========================================
# Stage 3: Database migration image
# =========================================

FROM build AS migration

ENV NODE_ENV=production

USER node

CMD ["./node_modules/.bin/prisma", "migrate", "deploy"]


# =========================================
# Stage 4: Production dependencies
# =========================================

FROM build AS production-dependencies

RUN npm prune --omit=dev --ignore-scripts


# =========================================
# Stage 5: Final application image
# =========================================

FROM base AS runtime

ENV NODE_ENV=production

ENV PORT=3000

COPY --from=build /app/package.json ./package.json

COPY --from=production-dependencies \
    /app/node_modules ./node_modules

COPY --from=build /app/dist ./dist

COPY --from=build /app/public ./public

USER node

EXPOSE 3000

CMD ["node", "dist/src/server.js"]