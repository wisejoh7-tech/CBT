# Stage 1: Build frontend and backend
FROM node:22.13-alpine AS build

WORKDIR /app

# Copy package manifests
COPY package*.json ./
COPY server/package*.json ./server/

RUN npm ci
RUN cd server && npm ci

# Copy all source files
COPY . .

# Build frontend and backend
RUN npm run build
RUN cd server && npx tsc

# Stage 2: Production runtime
FROM node:22.13-alpine

WORKDIR /app

# Copy package manifests
COPY package*.json ./
COPY server/package*.json ./server/

RUN cd server && npm ci --omit=dev

# Copy build artifacts
COPY --from=build /app/dist ./dist
COPY --from=build /app/server/dist ./server/dist

# Set environment variables
ENV NODE_ENV=production
ENV PORT=10000

EXPOSE 10000

WORKDIR /app/server

CMD ["node", "dist/index.js"]
