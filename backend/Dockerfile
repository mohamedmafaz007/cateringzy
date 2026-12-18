# Production Multi-Stage Dockerfile for Cateringzy NestJS API
FROM node:22-alpine AS builder

WORKDIR /app

# Copy dependency manifests
COPY package*.json ./
COPY prisma ./prisma/

RUN npm ci

# Generate Prisma Client
RUN npx prisma generate

# Copy source and compile
COPY tsconfig*.json ./
COPY nest-cli.json ./
COPY src ./src/

RUN npm run build

# ---- Production Runtime ----
FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production

# Create non-root user and persistent upload directory
RUN addgroup -S cateringzy && adduser -S cateringzy -G cateringzy \
  && mkdir -p /app/uploads/profiles \
  && chown -R cateringzy:cateringzy /app

COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/dist ./dist

USER cateringzy

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://localhost:3000/api/v1/health || exit 1

CMD ["sh", "-c", "(npx prisma migrate deploy || (sleep 3 && npx prisma migrate deploy) || (sleep 5 && npx prisma migrate deploy)) && node dist/main.js"]

