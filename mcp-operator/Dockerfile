FROM node:22-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY bot ./bot
COPY mcp ./mcp
COPY tsconfig.json ./

ENV NODE_ENV=production
EXPOSE 3000

CMD ["npm", "start"]
