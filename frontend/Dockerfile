# Builds the app (type check + bundle) and serves the build with `vite preview`,
# which reuses `server.proxy` from vite.config.ts: /api/* goes to API_PROXY_TARGET.
FROM node:26.15.1-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

EXPOSE 5173
CMD ["node_modules/.bin/vite", "preview", "--host", "0.0.0.0", "--port", "5173", "--strictPort"]
