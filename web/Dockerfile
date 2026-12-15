# Terra IA web (railway-staging S1): the Next.js backoffice as a standalone Node server. Build context: the repository
# root (docker build -f web/Dockerfile .), so the help and business documents can be copied in; .dockerignore keeps the
# context to web/ (without node_modules, .next or tests), docs/help and docs/business.
# Runtime variables: PORT (Railway), AGRO_BACKOFFICE=1, AGRO_API_URL (the API on the private network).

FROM node:22-alpine AS deps
WORKDIR /src/web
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable && corepack prepare pnpm@11.5.0 --activate
COPY web/package.json web/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY web/ ./
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm exec next build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000 \
    AGRO_DOCS_DIR=/app/docs
COPY --from=build --chown=node:node /src/web/.next/standalone ./
COPY --from=build --chown=node:node /src/web/.next/static ./.next/static
COPY --chown=node:node docs/help ./docs/help
COPY --chown=node:node docs/business ./docs/business
USER node
EXPOSE 3000
CMD ["node", "server.js"]
