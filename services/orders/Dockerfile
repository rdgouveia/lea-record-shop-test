# ---- build ----
FROM node:20-alpine AS builder
WORKDIR /app

COPY package*.json ./
COPY packages/database/package*.json ./packages/database/
COPY services/orders/package*.json ./services/orders/

RUN npm install --workspaces --include-workspace-root

COPY packages/database/ ./packages/database/
COPY services/orders/ ./services/orders/
COPY tsconfig.base.json ./

RUN npm run db:generate
RUN npm run build -w @lea-record-shop/database
RUN npm run build -w @lea-record-shop/orders

# ---- runtime ----
FROM node:20-alpine
WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/database/dist ./packages/database/dist
COPY --from=builder /app/services/orders/dist ./services/orders/dist

EXPOSE 3003
CMD ["node", "services/orders/dist/index.js"]
