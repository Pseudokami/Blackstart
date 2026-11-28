FROM node:26-alpine AS base
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/web/package.json ./apps/web/package.json
RUN npm ci

COPY apps/web ./apps/web
RUN npm --workspace apps/web run build

EXPOSE 3000
CMD ["npm", "--workspace", "apps/web", "run", "start"]
