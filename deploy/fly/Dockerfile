# ULC engine worker on Fly.io. Build context: the ulc-engine folder (see .dockerignore: allow-list).
# Contains NO client data and NO V7.5 prompt: both live on the encrypted volume mounted at /data.
FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
# --ignore-scripts skips ffmpeg-static's binary download (video rendering is not done here)
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY scripts ./scripts
COPY config ./config
COPY schemas ./schemas
COPY prompts ./prompts
COPY deploy/fly/start.sh /start.sh
# files from OneDrive arrive as mode 700 (owner only): make the code readable for the unprivileged "node" user
RUN chmod 755 /start.sh && rm -f prompts/02_pmf_assessment_v7_5.md && chmod -R a+rX,go-w /app
CMD ["/start.sh"]
