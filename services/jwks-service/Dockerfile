FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY lib ./lib
COPY services/jwks-service ./services/jwks-service

EXPOSE 4001

CMD ["node", "services/jwks-service/index.js"]
