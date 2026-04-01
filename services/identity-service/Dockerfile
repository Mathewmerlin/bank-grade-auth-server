FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY lib ./lib
COPY services/identity-service ./services/identity-service

EXPOSE 4003

CMD ["node", "services/identity-service/index.js"]
