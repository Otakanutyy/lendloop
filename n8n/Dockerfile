# syntax=docker/dockerfile:1
FROM n8nio/n8n:2.50.6

# Pin the data folder to the volume path. On Railway the process runs as root
# (RAILWAY_RUN_UID=0), so HOME is /root and n8n would otherwise write to
# /root/.n8n, outside the volume, and lose its database on every deploy.
ENV N8N_USER_FOLDER=/home/node \
    N8N_PORT=5678 \
    GENERIC_TIMEZONE=UTC \
    TZ=UTC \
    N8N_BLOCK_ENV_ACCESS_IN_NODE=true \
    N8N_ENFORCE_SETTINGS_FILE_PERMISSIONS=true \
    N8N_DIAGNOSTICS_ENABLED=false \
    N8N_PERSONALIZATION_ENABLED=false \
    N8N_VERSION_NOTIFICATIONS_ENABLED=false \
    EXECUTIONS_DATA_PRUNE=true \
    EXECUTIONS_DATA_MAX_AGE=168

COPY --chown=node:node workflows /lendloop/workflows
COPY --chown=node:node docker/bootstrap.mjs /lendloop/bootstrap.mjs
COPY --chown=node:node --chmod=0755 docker/entrypoint.sh /lendloop/entrypoint.sh

ENTRYPOINT ["tini", "--", "/lendloop/entrypoint.sh"]
