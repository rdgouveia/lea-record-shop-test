# ---- build ----
FROM node:20-alpine AS builder
WORKDIR /app

COPY package*.json ./
COPY packages/database/package*.json ./packages/database/
COPY services/customers/package*.json ./services/customers/

RUN npm install --workspaces --include-workspace-root

COPY packages/database/ ./packages/database/
COPY services/customers/ ./services/customers/
COPY tsconfig.base.json ./

RUN npm run db:generate
RUN npm run build -w @lea-record-shop/database
RUN npm run build -w @lea-record-shop/customers

# ---- runtime ----
FROM node:20-alpine
WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/packages/database/dist ./packages/database/dist
COPY --from=builder /app/services/customers/dist ./services/customers/dist

EXPOSE 3002
CMD ["node", "services/customers/dist/index.js"]
