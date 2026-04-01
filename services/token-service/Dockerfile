FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY lib ./lib
COPY services/token-service ./services/token-service

EXPOSE 4002

CMD ["node", "services/token-service/index.js"]
