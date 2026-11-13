# نسخه‌ی وب اپ موبایل برای اجرای محلی (Expo web export)؛ API روی همان مبدأ (/api/v1)
ARG NODE_IMAGE=node:22-bookworm-slim
FROM ${NODE_IMAGE} AS build
ARG NPM_REGISTRY=https://registry.npmjs.org/
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY e2e/package.json e2e/
RUN npm config set registry "$NPM_REGISTRY" && npm ci -w @avajeh/shared --include-workspace-root --no-audit --no-fund && npm run build -w @avajeh/shared
COPY apps/mobile/package.json apps/mobile/package-lock.json apps/mobile/
RUN cd apps/mobile && npm ci --no-audit --no-fund
COPY apps/mobile apps/mobile
RUN cd apps/mobile && EXPO_PUBLIC_API_URL=/api/v1 npx expo export --platform web --output-dir /out

FROM ${NODE_IMAGE}
COPY --from=build /out /srv/app
COPY deploy/local/serve-app.mjs /serve-app.mjs
USER node
EXPOSE 8090
CMD ["node", "/serve-app.mjs"]
