#!/usr/bin/env bash
# 服务器更新脚本：拉最新代码 → 装依赖(按需) → 构建前端 → 重启后端。
# 首次部署见 README 或 docs；本脚本用于已配好环境后的日常更新。
# 用法：在项目根目录执行  bash deploy.sh
set -euo pipefail

cd "$(dirname "$0")"

echo "==> [1/5] 拉取最新代码 (origin/main)"
BEFORE=$(git rev-parse HEAD)
git pull origin main
AFTER=$(git rev-parse HEAD)

if [ "$BEFORE" = "$AFTER" ]; then
  echo "==> 代码无更新，仍继续重建以确保一致。"
fi

# 只有 package.json / lock 变了才重装依赖，省时间。
echo "==> [2/5] 检查依赖是否变化"
if git diff --name-only "$BEFORE" "$AFTER" | grep -qE 'package(-lock)?\.json'; then
  echo "    依赖有变化，执行 npm install"
  PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install
else
  echo "    依赖无变化，跳过"
fi

echo "==> [3/5] 构建前端 (npm run build)"
npm run build

echo "==> [4/5] 重启后端 (PM2)"
if pm2 describe shuxiang > /dev/null 2>&1; then
  pm2 restart shuxiang --update-env
else
  pm2 start ecosystem.config.cjs
  pm2 save
fi

echo "==> [5/5] 健康检查"
sleep 2
PORT=$(grep -E '^PORT=' .env 2>/dev/null | cut -d= -f2 || echo 3001)
PORT=${PORT:-3001}
if curl -sf "http://localhost:${PORT}/api/config" > /dev/null; then
  echo "✅ 部署成功，后端在 :${PORT} 正常响应"
else
  echo "⚠️  健康检查失败，请看日志： pm2 logs shuxiang"
  exit 1
fi
