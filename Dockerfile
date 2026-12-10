FROM node:20-alpine

WORKDIR /app

# Install dependencies (includes tsx for running server.ts)
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps

# Copy application source
COPY . .

# Build frontend bundle (bake public Vite env vars if provided)
ARG VITE_TWITCH_PARENT=copshub.in
ENV VITE_TWITCH_PARENT=$VITE_TWITCH_PARENT
ARG VITE_ENABLE_STUDIO=false
ENV VITE_ENABLE_STUDIO=$VITE_ENABLE_STUDIO
ARG VITE_ENABLE_LIVE=false
ENV VITE_ENABLE_LIVE=$VITE_ENABLE_LIVE
ARG VITE_ENABLE_ARENA=false
ENV VITE_ENABLE_ARENA=$VITE_ENABLE_ARENA
RUN npm run build

ENV NODE_ENV=production
ENV PORT=8080

EXPOSE 8080

CMD ["./node_modules/.bin/tsx", "server.ts"]
