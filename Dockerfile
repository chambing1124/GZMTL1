FROM node:24-slim AS web-build
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
COPY data/content/ /app/data/content/
RUN npm run build

FROM node:24-slim
ENV NODE_ENV=production PORT=8787
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server/src/ ./src/
COPY --from=web-build /app/web/dist/ /app/web/dist/
COPY --chown=node:node data/content/ /app/data/content/
RUN mkdir -p var && chown node:node var
USER node
VOLUME ["/app/server/var"]
EXPOSE 8787
CMD ["node", "src/index.js"]
