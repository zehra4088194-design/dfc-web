FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN --mount=type=secret,id=build_ca if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi; npm ci --omit=dev --no-audit --no-fund
COPY server.mjs storage.mjs seed.json ./
COPY public ./public
COPY storefront ./storefront
COPY index.html ./storefront/index.html
RUN test -s storefront/index.html && chmod -R a+rX public storefront server.mjs storage.mjs seed.json package.json
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000 DATA_DIR=/tmp/mfc
USER node
EXPOSE 3000
CMD ["node","server.mjs"]
