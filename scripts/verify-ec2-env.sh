#!/usr/bin/env bash
# Run ON EC2 from ~/intakeflow — checks live env without printing secrets.
set -euo pipefail
cd "$(dirname "$0")/.." 2>/dev/null || cd ~/intakeflow

echo "=== Working directory ==="
pwd

if [[ ! -f backend/.env ]]; then
  echo "FAIL: backend/.env missing"
  echo "Create it from backend/.env.ec2.example and fill secrets."
  exit 1
fi

echo "=== Required keys present? ==="
for key in DATABASE_URL SECRET_KEY FRONTEND_URL CORS_ORIGINS SMTP_HOST SMTP_PORT SMTP_FROM; do
  if grep -q "^${key}=" backend/.env; then
    echo "OK  $key"
  else
    echo "MISS $key"
  fi
done

echo
echo "=== Live values (safe to show) ==="
grep -E '^(FRONTEND_URL|CORS_ORIGINS|SMTP_HOST|SMTP_PORT|SMTP_USE_TLS|AWS_S3_BUCKET|AWS_S3_REGION)=' backend/.env || true

echo
echo "=== Sanity checks ==="
if grep -q 'FRONTEND_URL=http://localhost' backend/.env; then
  echo "WARN: FRONTEND_URL still points at localhost — fix for EC2"
fi
if grep -q 'SMTP_HOST=127.0.0.1' backend/.env || grep -q 'SMTP_PORT=1025' backend/.env; then
  echo "WARN: SMTP looks like Mailpit (local) — use smtp.gmail.com:587 on EC2"
fi
if ! grep -q 'CORS_ORIGINS=http://' backend/.env; then
  echo "WARN: CORS_ORIGINS missing or empty — login will fail in the browser"
fi

echo
echo "=== Container env (if api is running) ==="
if command -v docker-compose >/dev/null 2>&1; then
  docker-compose exec -T api printenv FRONTEND_URL CORS_ORIGINS SMTP_HOST 2>/dev/null \
    || echo "API container not running or compose unavailable"
else
  echo "docker-compose not in PATH"
fi
