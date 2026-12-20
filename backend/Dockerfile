# Build stage: compile TypeScript (decorators need tsc, so the API always runs from dist/)
FROM node:26.15.1-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# Runtime stage: production dependencies and compiled JavaScript only
FROM node:26.15.1-alpine
ENV NODE_ENV=production \
    NPM_CONFIG_UPDATE_NOTIFIER=false
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=build /app/dist ./dist

USER node
EXPOSE 3000

# Exec form: node is PID 1 and receives SIGTERM, so shutdown closes HTTP and the databases cleanly.
# The same image runs the one-shot `npm run db:deploy` (migrations + seed) in docker-compose.
CMD ["node", "dist/server.js"]
