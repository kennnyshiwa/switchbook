# Build stage
FROM node:20-alpine AS builder

# Install dependencies for native modules
RUN apk add --no-cache libc6-compat

WORKDIR /app

# Copy package files
COPY package*.json ./
COPY prisma ./prisma/

# Install dependencies
RUN npm ci

# Copy source code
COPY . .

# Generate Prisma client
RUN npx prisma generate

# Build the application
RUN npm run build
RUN npm run build:force-curves-sync

# Stage the locked local Prisma CLI (and only its runtime dependencies) for the
# migrations the container runs at startup.
RUN node scripts/stage-prisma-cli.cjs /prisma-cli

# Production stage
FROM node:20-alpine AS runner

WORKDIR /app

# Create non-root user
RUN addgroup -g 1001 -S nodejs
RUN adduser -S nextjs -u 1001

# Install dependencies for runtime
RUN apk add --no-cache libc6-compat

# The npm shipped with node:20-alpine bundles a vulnerable node-tar
# (CVE-2026-59873); npm 10.9.11 bundles a fixed one. npm itself is kept because
# update-switchesdb.sh runs "npm run force-curves:sync" inside this container.
RUN npm install --global npm@10.9.11 && npm cache clean --force

# Copy built application
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
# Prisma CLI for "prisma migrate deploy" at container start (locked local version, no global install)
COPY --from=builder /prisma-cli/node_modules ./node_modules
# Keep a "prisma" command on PATH (a symlink to the local CLI, not a global install)
RUN ln -s /app/node_modules/prisma/build/index.js /usr/local/bin/prisma
COPY --chown=nextjs:nodejs --from=builder /app/prisma ./prisma
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/scripts/repair-kailh-infinite-merge.cjs ./dist/repair-kailh-infinite-merge.cjs

# Create uploads directory and cache directories
RUN mkdir -p /app/public/uploads /app/.next/cache && \
    chown -R nextjs:nodejs /app/public /app/.next/cache

# Switch to non-root user
USER nextjs

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/api/health', (r) => r.statusCode === 200 ? process.exit(0) : process.exit(1))"

CMD ["node", "server.js"]
