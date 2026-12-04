#!/bin/sh
# Run by the nginx image's entrypoint before nginx starts. Writes the
# config.json the app loads before it bootstraps (src/app/core/api-config.ts),
# so one image can point at any API without a rebuild.
set -eu

: "${API_BASE_URL:=http://localhost:8080}"

printf '{"apiBaseUrl": "%s"}\n' "$API_BASE_URL" > /usr/share/nginx/config/config.json
