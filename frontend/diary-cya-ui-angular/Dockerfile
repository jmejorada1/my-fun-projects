# Build with Node, serve with nginx as a non-root user (spec §4.8).
FROM node:24-alpine AS build
WORKDIR /app

# Lockfile first, so `npm ci` stays cached until dependencies change.
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

# Runs as uid 101 (nginx) and listens on 8080. The app files stay owned by
# root, so the server can't modify them; only the config folder is writable.
FROM nginxinc/nginx-unprivileged:1.27-alpine
USER root
RUN mkdir /usr/share/nginx/config && chown nginx:nginx /usr/share/nginx/config
COPY --from=build /app/dist/diary-cya-ui-angular/browser /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --chmod=755 write-config.sh /docker-entrypoint.d/40-write-config.sh
USER nginx

EXPOSE 8080
