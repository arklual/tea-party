FROM docker.io/library/node:24-alpine
RUN apk add --no-cache ffmpeg
WORKDIR /app
COPY server ./server
COPY site ./site
USER 1000:1000
CMD ["node", "server/server.js"]
