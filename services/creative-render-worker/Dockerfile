FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive
ENV NODE_ENV=production
ENV PORT=8080
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
ENV REMOTION_BROWSER_EXECUTABLE=/usr/bin/chromium

# System dependencies: Chromium (for Remotion), FFmpeg (audio mastering & mux), Python3 + numpy + edge-tts (commercial voices)
RUN apt-get update && apt-get install -y --no-install-recommends \
    chromium \
    ffmpeg \
    python3 \
    python3-pip \
    python3-numpy \
    fonts-liberation \
    fonts-dejavu-core \
    fonts-noto-color-emoji \
    ca-certificates \
    curl \
  && pip3 install --no-cache-dir --break-system-packages edge-tts \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY tsconfig.json ./
COPY assets ./assets
COPY tools ./tools
COPY src ./src

# Pre-bundle Remotion composition at image build time so runtime requests start rendering immediately (<1s overhead)
RUN npm run bundle

EXPOSE 8080

CMD ["npm", "start"]
