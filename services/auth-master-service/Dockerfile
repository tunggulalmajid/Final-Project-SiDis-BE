FROM node:20-alpine

WORKDIR /app

COPY services/auth-master-service/package*.json ./
RUN npm install --omit=dev

COPY services/auth-master-service/src ./src
COPY proto /app/proto

EXPOSE 3001 50051

CMD ["node", "src/server.js"]
