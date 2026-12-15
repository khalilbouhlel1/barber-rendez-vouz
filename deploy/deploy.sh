#!/usr/bin/env bash
# Deploy from a checkout on the VPS. Run as a user that can restart the service.
set -euo pipefail

cd /opt/barber
npm ci
npm run build
sudo systemctl restart barber
sudo systemctl --no-pager status barber --lines=5
