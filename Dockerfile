FROM node:20-alpine

WORKDIR /app

# Install dependencies (includes tsx for running server.ts)
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps

# Copy application source
COPY . .

# Build frontend bundle (bake public Vite env vars if provided via .env.production or build args)
ARG VITE_TWITCH_PARENT=copshub.in
ENV VITE_TWITCH_PARENT=$VITE_TWITCH_PARENT
RUN npm run build

ENV NODE_ENV=production
ENV PORT=8080

EXPOSE 8080

CMD ["./node_modules/.bin/tsx", "server.ts"]
