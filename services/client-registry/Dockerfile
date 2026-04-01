FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY lib ./lib
COPY services/client-registry ./services/client-registry

EXPOSE 4005

CMD ["node", "services/client-registry/index.js"]
