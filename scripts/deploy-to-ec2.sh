#!/usr/bin/env bash
# Safe redeploy: syncs code to EC2 but NEVER overwrites backend/.env
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PEM="${EC2_PEM:-$HOME/Downloads/intakeflow-ec2.pem}"
HOST="${EC2_HOST:-}"
USER_NAME="${EC2_USER:-ec2-user}"

if [[ -z "$HOST" ]]; then
  echo "Usage:"
  echo "  EC2_HOST=32.237.98.220 ./scripts/deploy-to-ec2.sh"
  echo
  echo "Optional:"
  echo "  EC2_PEM=~/Downloads/intakeflow-ec2.pem"
  exit 1
fi

if [[ ! -f "$PEM" ]]; then
  echo "PEM not found: $PEM"
  exit 1
fi

echo "==> Syncing code to ${USER_NAME}@${HOST}:~/intakeflow"
echo "    (backend/.env on EC2 is left alone)"

rsync -avz --progress \
  -e "ssh -i ${PEM}" \
  --exclude 'backend/venv' \
  --exclude 'backend/.env' \
  --exclude 'frontend/node_modules' \
  --exclude 'frontend/dist' \
  --exclude 'backend/uploads' \
  --exclude '.git' \
  "${ROOT}/" "${USER_NAME}@${HOST}:~/intakeflow/"

echo
echo "==> Rebuild on EC2 (run these after SSH):"
cat <<EOF

ssh -i ${PEM} ${USER_NAME}@${HOST}

cd ~/intakeflow
# Confirm live env (should show your public IP + smtp.gmail.com)
grep -E '^(FRONTEND_URL|CORS_ORIGINS|SMTP_HOST)=' backend/.env

export VITE_API_URL=http://${HOST}:8000/api/v1
docker-compose up -d --build

docker-compose ps
docker-compose exec -T api printenv FRONTEND_URL CORS_ORIGINS SMTP_HOST

EOF

echo "Done syncing. Finish with the SSH steps above."
echo "Remember: EC2 security group needs TCP 80 and 8000 open."
