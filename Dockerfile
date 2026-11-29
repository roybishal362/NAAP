# ---- build the web app ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- app and local speech runtime ----
FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000 NAAP_PYTHON=/opt/voice/bin/python
COPY server/requirements.txt /tmp/voice-requirements.txt
RUN apt-get update && apt-get install -y --no-install-recommends python3-venv libgomp1 \
    && python3 -m venv /opt/voice && /opt/voice/bin/pip install --no-cache-dir -r /tmp/voice-requirements.txt \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY server ./server
EXPOSE 3000
USER node
CMD ["node", "server/index.mjs"]
