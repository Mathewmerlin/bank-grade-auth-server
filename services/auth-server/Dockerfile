FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY lib ./lib
COPY services/auth-server ./services/auth-server

EXPOSE 4000

CMD ["node", "services/auth-server/index.js"]
