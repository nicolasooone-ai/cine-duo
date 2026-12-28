#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${DIR}"

if ! git remote get-url origin >/dev/null 2>&1; then
  echo "Aucun remote GitHub 'origin' configuré."
  echo "Ajoute ton dépôt avec :"
  echo "  git -C \"${DIR}\" remote add origin https://github.com/<TON_PSEUDO>/cine-duo.git"
  exit 1
fi

MSG="${1:-Mise à jour CinéDuo ($(date '+%Y-%m-%d %H:%M'))}"

git add -A
if git diff --cached --quiet; then
  echo "Aucun changement local à commiter. Synchronisation avec origin/main..."
else
  git commit -m "${MSG}"
fi

git push -u origin main
echo "Déploiement poussé sur origin/main — GitHub Pages va se mettre à jour automatiquement (~25 s)."
