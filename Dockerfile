FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.14.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/core/package.json packages/core/
COPY packages/web3-core/package.json packages/web3-core/
COPY packages/web3-mcp-server/package.json packages/web3-mcp-server/
COPY apps/aegismesh-os/package.json apps/aegismesh-os/
COPY apps/sentineltwin-os/package.json apps/sentineltwin-os/
COPY apps/curator-os/package.json apps/curator-os/
COPY apps/portal/package.json apps/portal/
COPY apps/crew-os/package.json apps/crew-os/
COPY apps/forge-os/package.json apps/forge-os/
COPY apps/intent-os/package.json apps/intent-os/
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm --filter @hackathon/core --filter @hackathon/web3-core --filter @hackathon/web3-mcp-server --filter @hackathon/aegismesh-os --filter @hackathon/sentineltwin-os --filter @hackathon/curator-os --filter @hackathon/portal build

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build /app /app
EXPOSE 4104 4105 4106 5100
CMD ["pnpm", "dev:aegis:api"]
