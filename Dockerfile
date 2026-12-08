FROM node:22-bookworm-slim

# ffmpeg 用于 MP3 / OGG / FLAC / M4A / AMR；WAV 与 SILK 不依赖它
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY music-analyzer.js ./music-analyzer.js
COPY integrations/server/package.json integrations/server/package-lock.json ./integrations/server/
RUN cd integrations/server && npm ci --omit=dev --no-audit --no-fund

COPY integrations/server/*.mjs ./integrations/server/

ENV HOST=0.0.0.0
ENV PORT=8787
EXPOSE 8787

WORKDIR /app/integrations/server
CMD ["node", "server.mjs"]
