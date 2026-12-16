FROM node:24-alpine

WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
RUN npm ci --workspace frontend --workspace-root

COPY frontend ./frontend
ENV HOST=0.0.0.0
ENV PULSE_API_TARGET=http://backend:5000
EXPOSE 5173
CMD ["npm", "run", "dev", "--workspace", "frontend", "--", "--host", "0.0.0.0"]
