#!/bin/bash
# Run ON EC2 from ~/intakeflow after SSH.
set -e
cd ~/intakeflow

echo "=== 1) Does API code send request emails? ==="
grep -n "New document request\|deliver_link" backend/app/api/v1/requests.py || echo "MISSING email code — redeploy requests.py"

echo
echo "=== 2) SMTP settings on disk ==="
grep ^SMTP_ backend/.env | sed -E 's/(SMTP_PASSWORD=).*/\1[HIDDEN]/ s/(SMTP_USERNAME=).*/\1[HIDDEN]/'

echo
echo "=== 3) SMTP inside running container ==="
docker-compose exec -T api printenv SMTP_HOST SMTP_PORT SMTP_FROM SMTP_USE_TLS

echo
echo "=== 4) Recent API logs (send + email) ==="
docker-compose logs api --tail 100 | grep -E "send|Email failed|Request sent|502|Error" || true
