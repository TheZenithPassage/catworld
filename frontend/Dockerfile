FROM node:22-alpine AS build

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

RUN mkdir -p /tmp/frontend-build \
    && if [ -f dist/catworld-frontend/browser/index.html ]; then \
         cp -r dist/catworld-frontend/browser/* /tmp/frontend-build/; \
       else \
         cp -r dist/catworld-frontend/* /tmp/frontend-build/; \
       fi

FROM nginx:alpine
ARG SOURCE_REPOSITORY
ARG SOURCE_SHA
ARG RELEASE_TAG
LABEL org.opencontainers.image.source="https://github.com/${SOURCE_REPOSITORY}" \
      org.opencontainers.image.revision="${SOURCE_SHA}" \
      org.opencontainers.image.version="${RELEASE_TAG}"

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx-server.conf nginx-admin-api.conf nginx-demo.conf nginx-demo-api.conf nginx-demo-real-ip.conf /etc/nginx/
COPY docker-entrypoint.d/40-runtime-config.sh /docker-entrypoint.d/40-runtime-config.sh
COPY --from=build /tmp/frontend-build /usr/share/nginx/html

RUN chmod +x /docker-entrypoint.d/40-runtime-config.sh

EXPOSE 80
EXPOSE 8081

COPY nginx-intake.conf /etc/nginx/conf.d/intake.conf
COPY intake-site/ /usr/share/nginx/intake-site/
COPY public/fonts/ /usr/share/nginx/intake-site/fonts/
COPY public/catworld-logo.png public/catworld-mark.svg /usr/share/nginx/intake-site/
EXPOSE 8082
