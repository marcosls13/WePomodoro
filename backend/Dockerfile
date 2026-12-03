FROM node:24-slim

# Run as the unprivileged "node" user (uid 1000) so files written into the
# bind-mounted source tree, like src/generated, aren't owned by root.
RUN mkdir /app && chown node:node /app
USER node
WORKDIR /app

COPY --chown=node:node package*.json ./
USER root
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
USER node

COPY --chown=node:node . .

EXPOSE 3000

CMD ["npm", "run", "dev"]
