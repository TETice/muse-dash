# Node 版本锁死，零 npm 依赖，所以没有 install 步骤、不会装出不一样的版本。
FROM node:22.14.0-alpine
WORKDIR /app
COPY . .
ENV HOST=0.0.0.0 PORT=3000 DATA_DIR=/data
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["sh", "-c", "node scripts/download-wallpapers.mjs; exec node server/index.mjs"]
