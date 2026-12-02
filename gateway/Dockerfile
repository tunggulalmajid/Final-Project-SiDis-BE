FROM node:20-alpine

WORKDIR /app

COPY gateway/package*.json ./
RUN npm install --omit=dev

COPY gateway/src ./src
COPY docs/api /app/docs/api

EXPOSE 8000

CMD ["node", "src/server.js"]
