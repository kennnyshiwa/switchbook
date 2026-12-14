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
RUN node -e 'const fs=require("fs"),path=require("path");const found=[];(function walk(d){let es;try{es=fs.readdirSync(d,{withFileTypes:true})}catch{return}for(const e of es){const p=path.join(d,e.name);if(e.isDirectory()){if(p!=="/proc"&&p!=="/sys")walk(p)}else if(e.name==="package.json"&&path.basename(d)==="cross-spawn"){found.push(p)}}})("/");let bad=0;for(const f of found){const v=JSON.parse(fs.readFileSync(f,"utf8")).version;const [a,b]=v.split(".").map(Number);const ok=a>7||(a===7&&b>=1);console.log((ok?"ok  ":"BAD ")+f+" "+v);if(!ok)bad++}console.log("cross-spawn copies found: "+found.length);if(bad)process.exit(1)' &&     npm --version && npm run | grep -q 'force-curves:sync' && echo 'npm run lists force-curves:sync'

# Switch to non-root user
USER nextjs

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/api/health', (r) => r.statusCode === 200 ? process.exit(0) : process.exit(1))"

CMD ["node", "server.js"]
