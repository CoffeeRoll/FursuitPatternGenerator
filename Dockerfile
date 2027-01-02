# The Fursuit Designer as a container: the static app served by nginx on port 8080 (see deploy-cluster.sh).
#   docker build --build-arg APP_COMMIT=$(git rev-parse --short HEAD) -t fursuit-designer .
#   docker run --rm -p 8080:8080 fursuit-designer

# ---- Build the app ----
FROM docker.io/library/node:22-alpine AS web
WORKDIR /web
COPY client/package.json client/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
# Shown in the About box (there's no .git in the image to read it from).
ARG APP_COMMIT=""
RUN APP_COMMIT="$APP_COMMIT" npm run build

# ---- Serve it: nginx as a non-root user ----
FROM docker.io/nginxinc/nginx-unprivileged:stable-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=web /web/dist /usr/share/nginx/html
EXPOSE 8080
