# SkillBridge Backend Dockerfile (Production Node.js 22 Alpine)
FROM node:22-alpine

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=5000

# Install production dependencies only for smaller image and faster builds
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy backend source code
COPY . .

# Run as unprivileged node user
RUN chown -R node:node /app
USER node

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5000) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
