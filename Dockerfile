# ==============================================================================
# UbicaDog Unified Monorepo Dockerfile (Frontend PWA + Backend API + Socket.IO)
# Ideal for single-server deployments on Hostinger KVM VPS or AWS Lightsail/EC2
# ==============================================================================

# 1. Build Frontend Web PWA (Vite + React + MUI v6)
FROM node:22-bookworm-slim AS client-builder
WORKDIR /app/client

ARG VITE_API_URL=""
ARG VITE_SOCKET_URL=""
ARG VITE_GOOGLE_MAPS_API_KEY=""
ARG VITE_GOOGLE_PLAY_URL=""
ARG VITE_APPLE_APP_STORE_URL=""

ENV VITE_API_URL=${VITE_API_URL}
ENV VITE_SOCKET_URL=${VITE_SOCKET_URL}
ENV VITE_GOOGLE_MAPS_API_KEY=${VITE_GOOGLE_MAPS_API_KEY}
ENV VITE_GOOGLE_PLAY_URL=${VITE_GOOGLE_PLAY_URL}
ENV VITE_APPLE_APP_STORE_URL=${VITE_APPLE_APP_STORE_URL}

COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# 2. Build Backend API + Prisma Client
FROM node:22-bookworm-slim AS server-builder
RUN apt-get update -y && apt-get install -y openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app/server

COPY server/package*.json ./
COPY server/prisma ./prisma/
RUN npm ci
COPY server/ ./
RUN npm run build

# 3. Lean Production Runtime Image
FROM node:22-bookworm-slim AS runner
RUN apt-get update -y && apt-get install -y openssl ca-certificates curl && rm -rf /var/lib/apt/lists/*
WORKDIR /app/server

ENV NODE_ENV=production
ENV PORT=5001
ENV SERVE_STATIC_CLIENT=true
ENV CLIENT_DIST_PATH=/app/client/dist

COPY --from=server-builder /app/server/package*.json ./
COPY --from=server-builder /app/server/node_modules ./node_modules
COPY --from=server-builder /app/server/prisma ./prisma
COPY --from=server-builder /app/server/dist ./dist
COPY --from=client-builder /app/client/dist /app/client/dist

EXPOSE 5001

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS http://localhost:5001/api/health || exit 1

CMD ["npm", "start"]
