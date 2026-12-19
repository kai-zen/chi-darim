FROM node:22-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# npm 10 runs node-gyp for better-sqlite3 even when a prebuilt binding exists.
RUN apk add --no-cache python3 make g++
COPY package.json package-lock.json ./
RUN npm_config_nodedir=/usr/local npm ci

COPY . .
RUN NEXT_OUTPUT=standalone npm run build
# Compile the existing migration command so the runtime doesn't need tsx.
RUN ./node_modules/.bin/tsc scripts/migrate.ts --outDir .next/standalone \
    --module commonjs --target es2022 --esModuleInterop --skipLibCheck

FROM node:22-alpine AS runner
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 \
    NODE_ENV=production \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    DATABASE_PATH=/var/lib/chi-darim/family.sqlite \
    FAMILY_TIME_ZONE=Asia/Tehran

COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public
COPY --from=builder /app/migrations ./migrations
COPY --from=builder /app/node_modules/server-only ./node_modules/server-only
RUN mkdir -p /var/lib/chi-darim .next/cache && chown node:node /var/lib/chi-darim .next/cache

USER node
# Verify the native SQLite binding and migrations without creating a database file.
RUN DATABASE_PATH=:memory: node --conditions=react-server scripts/migrate.js
EXPOSE 3000
CMD ["sh", "-c", "node --conditions=react-server scripts/migrate.js && exec node server.js"]
