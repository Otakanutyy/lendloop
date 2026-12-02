# syntax=docker/dockerfile:1
FROM n8nio/n8n:2.50.6

ENV N8N_PORT=5678 \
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
