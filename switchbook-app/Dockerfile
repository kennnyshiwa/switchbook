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
# npm 11.21.3 no longer bundles cross-spawn (GHSA-ghv9-86vm-4v8m; npm 10.9.11
# bundled 7.0.6), still bundles tar 7.5.22, and supports Node 20.
RUN npm install --global npm@11.21.3 && npm cache clean --force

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

# Fail the build if any cross-spawn in the image is below 7.1.0, and prove npm
# still runs scripts (the weekly force-curves sync uses "npm run").
# Exception: /app/node_modules/next/dist/compiled/cross-spawn is Next's built-in copy, has no version field, and its Windows-only path is inert on Linux.
RUN echo Y29uc3QgZnM9cmVxdWlyZSgiZnMiKSxwYXRoPXJlcXVpcmUoInBhdGgiKTsKY29uc3QgRVg9Ii9hcHAvbm9kZV9tb2R1bGVzL25leHQvZGlzdC9jb21waWxlZC9jcm9zcy1zcGF3bi9wYWNrYWdlLmpzb24iOwpjb25zdCBmb3VuZD1bXTsKKGZ1bmN0aW9uIHdhbGsoZCl7bGV0IGVzO3RyeXtlcz1mcy5yZWFkZGlyU3luYyhkLHt3aXRoRmlsZVR5cGVzOnRydWV9KX1jYXRjaHtyZXR1cm59CmZvcihjb25zdCBlIG9mIGVzKXtjb25zdCBwPXBhdGguam9pbihkLGUubmFtZSk7CmlmKGUuaXNEaXJlY3RvcnkoKSl7aWYocCE9PSIvcHJvYyImJnAhPT0iL3N5cyIpd2FsayhwKX0KZWxzZSBpZihlLm5hbWU9PT0icGFja2FnZS5qc29uIiYmcGF0aC5iYXNlbmFtZShkKT09PSJjcm9zcy1zcGF3biIpZm91bmQucHVzaChwKX19KSgiLyIpOwpsZXQgYmFkPTA7CmZvcihjb25zdCBmIG9mIGZvdW5kKXsKIGlmKGY9PT1FWCl7Y29uc29sZS5sb2coIkVYRU1QVCAiK2YrIiAoTmV4dC5qcyBidWlsdC1pbiBjb3B5LCBubyB2ZXJzaW9uIGZpZWxkKSIpO2NvbnRpbnVlfQogbGV0IHY7dHJ5e3Y9SlNPTi5wYXJzZShmcy5yZWFkRmlsZVN5bmMoZiwidXRmOCIpKS52ZXJzaW9ufWNhdGNoKGUpe3Y9dW5kZWZpbmVkfQogY29uc3QgbT10eXBlb2Ygdj09PSJzdHJpbmciJiYvXihcZCspXC4oXGQrKVwuKFxkKykvLmV4ZWModik7CiBjb25zdCBvaz0hIW0mJihOdW1iZXIobVsxXSk+N3x8KE51bWJlcihtWzFdKT09PTcmJk51bWJlcihtWzJdKT49MSkpOwogY29uc29sZS5sb2coKG9rPyJvayAgIjoiQkFEICIpK2YrIiAiKyh2PT09dW5kZWZpbmVkPyJubyB2ZXJzaW9uIjp2KSk7CiBpZighb2spYmFkKyt9CmNvbnNvbGUubG9nKCJjcm9zcy1zcGF3biBwYWNrYWdlLmpzb24gZmlsZXMgZm91bmQ6ICIrZm91bmQubGVuZ3RoKTsKaWYoYmFkKXtjb25zb2xlLmVycm9yKGJhZCsiIGNyb3NzLXNwYXduIGNvcHkvY29waWVzIGJlbG93IDcuMS4wIG9yIHVudmVyc2lvbmVkIik7cHJvY2Vzcy5leGl0KDEpfQo= | base64 -d | node && \
    npm --version && npm run | grep -q 'force-curves:sync' && echo 'npm run lists force-curves:sync'

# Switch to non-root user
USER nextjs

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/api/health', (r) => r.statusCode === 200 ? process.exit(0) : process.exit(1))"

CMD ["node", "server.js"]
