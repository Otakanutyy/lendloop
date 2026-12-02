# syntax=docker/dockerfile:1
FROM n8nio/n8n:2.50.6

COPY --chown=node:node workflows /lendloop/workflows
COPY --chown=node:node docker/bootstrap.mjs /lendloop/bootstrap.mjs
COPY --chown=node:node --chmod=0755 docker/entrypoint.sh /lendloop/entrypoint.sh

ENTRYPOINT ["tini", "--", "/lendloop/entrypoint.sh"]
