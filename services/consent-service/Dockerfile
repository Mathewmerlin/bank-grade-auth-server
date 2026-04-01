FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY lib ./lib
COPY services/consent-service ./services/consent-service

EXPOSE 4004

CMD ["node", "services/consent-service/index.js"]
