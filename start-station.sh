#!/bin/bash

# ProjectIV Personal Agent Workstation - Centralized Start Script
# Requires: pm2 (npm install -g pm2)

ROOT_DIR=$(pwd)
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIR="$ROOT_DIR/frontend"

echo "🚀 Launching ProjectIV Workstation..."

# 1. Start Backend PTY Bridge
echo "📡 Starting Backend PTY Bridge..."
cd "$BACKEND_DIR"
npx pm2 start server.js --name "piv-backend"

# 2. Start Frontend UI
echo "💻 Starting Frontend UI..."
cd "$FRONTEND_DIR"
# We use 'npm run dev' for development, or 'npm run start' if built
npx pm2 start npm --name "piv-frontend" -- run dev

# 3. Save PM2 list
npx pm2 save

echo "-------------------------------------------------------"
echo "✅ Station is ACTIVE"
echo "🌐 UI:      http://localhost:3000"
echo "📡 Bridge:  http://localhost:3001"
echo "📂 Memory:  $ROOT_DIR/workspace/MEMORY.md"
echo "-------------------------------------------------------"
echo "Use 'pm2 logs' to see real-time output."
echo "Use 'pm2 stop all' to shut down the station."
