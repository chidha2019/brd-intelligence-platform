FROM node:22-alpine AS build

WORKDIR /srv/semantic-console

COPY package.json ./
RUN npm install --no-audit --no-fund

COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src

ARG VITE_API_BASE_URL=
ARG VITE_TENANT_ID=11111111-1111-4111-8111-111111111111
ARG VITE_ENVIRONMENT_ID=22222222-2222-4222-8222-222222222222
ARG VITE_ACTOR_ID=local-governance-admin

ENV VITE_API_BASE_URL=$VITE_API_BASE_URL \
    VITE_TENANT_ID=$VITE_TENANT_ID \
    VITE_ENVIRONMENT_ID=$VITE_ENVIRONMENT_ID \
    VITE_ACTOR_ID=$VITE_ACTOR_ID

RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /srv/semantic-console/dist /usr/share/nginx/html

EXPOSE 8080

CMD ["nginx", "-g", "daemon off;"]

