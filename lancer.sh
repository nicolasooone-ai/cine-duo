#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${1:-8420}"
URL="http://localhost:${PORT}"

echo "🎬 CinéDuo démarré sur ${URL}"
echo "   Astuce téléphone (même Wi-Fi) : utilisez l'IP locale de votre PC sur le port ${PORT}"
echo "   Ctrl+C pour arrêter."

if command -v xdg-open >/dev/null 2>&1; then
  (sleep 0.6 && xdg-open "${URL}" >/dev/null 2>&1 || true) &
fi

cd "${DIR}"
exec python3 -m http.server "${PORT}" --bind 0.0.0.0
