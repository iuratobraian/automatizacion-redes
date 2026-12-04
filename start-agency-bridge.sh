#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

echo "🚀 Iniciando Puente Local Karen Studio (Puerto 5680)..."
node agency-bridge-server.mjs
