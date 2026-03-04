#!/usr/bin/env bash
set -euo pipefail

echo "[1/3] Installing dependencies..."
npm install

echo "[2/3] Generating maps..."
npm run gen-maps

echo "[3/3] Starting dev server..."
echo "Open http://localhost:5173"
npm run dev
