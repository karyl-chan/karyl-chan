# syntax=docker/dockerfile:1
# Multi-arch: `docker buildx build --platform linux/amd64,linux/arm64 .`
#
# The build stage runs on the builder's own platform ($BUILDPLATFORM):
# tsc emits plain JavaScript, the same for every architecture, so there is
# no need to emulate the target while compiling.
FROM --platform=$BUILDPLATFORM node:22-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# Production dependencies are installed on the target platform, so a
# native module you add later gets the binary for that architecture.
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --omit=dev

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV DATA_DIR=/app/data

COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY package.json karyl-service.json ./
# The service initializes its own state here on every start (see src/init.ts).
RUN mkdir -p /app/data && chown node:node /app/data
USER node

EXPOSE 3000
CMD ["node", "dist/index.js"]
