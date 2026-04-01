FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY lib ./lib
COPY services/audit-service ./services/audit-service

EXPOSE 4006

CMD ["node", "services/audit-service/index.js"]
