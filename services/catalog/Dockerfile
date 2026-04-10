# ---- build ----
FROM node:20-alpine AS builder
WORKDIR /app

# Copy workspace manifests first to leverage layer cache
COPY package*.json ./
COPY packages/database/package*.json ./packages/database/
COPY services/catalog/package*.json ./services/catalog/

RUN npm install --workspaces --include-workspace-root

# Copy source
COPY packages/database/ ./packages/database/
COPY services/catalog/ ./services/catalog/
COPY tsconfig.base.json ./

# Generate Prisma client then build
RUN npm run db:generate
RUN npm run build -w @lea-record-shop/database
RUN npm run build -w @lea-record-shop/catalog

# ---- runtime ----
FROM node:20-alpine
WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/database/dist ./packages/database/dist
COPY --from=builder /app/services/catalog/dist ./services/catalog/dist

EXPOSE 3001
CMD ["node", "services/catalog/dist/index.js"]
