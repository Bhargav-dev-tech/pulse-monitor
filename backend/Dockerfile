FROM node:24-alpine

WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
RUN npm ci --omit=dev --workspace backend --workspace-root

COPY backend/src ./backend/src
ENV HOST=0.0.0.0
ENV PORT=5000
EXPOSE 5000
CMD ["npm", "start", "--workspace", "backend"]
