#!/bin/sh
set -e

mkdir -p /app/uploads

case "${DATABASE_URL:-}" in
  postgres://*|postgresql://*)
    echo "[pdf-os] PostgreSQL DATABASE_URL detected — generating & syncing PostgreSQL schema..."
    npx prisma generate --schema=prisma/schema.postgresql.prisma
    npx prisma db push --schema=prisma/schema.postgresql.prisma --skip-generate
    ;;
  *)
    echo "[pdf-os] Using SQLite schema (local/ephemeral storage mode)."
    npx prisma db push --schema=prisma/schema.prisma --skip-generate
    ;;
esac

exec node dist/main
