#!/usr/bin/env bash
# 首次部署环境初始化（Ubuntu/Debian）。装 Node 20 + 编译工具 + Nginx + PM2。
# 只需在新服务器上跑一次。用法： sudo bash deploy/bootstrap.sh
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "请用 root 或 sudo 运行： sudo bash deploy/bootstrap.sh"
  exit 1
fi

echo "==> 更新系统包索引"
apt update && apt upgrade -y

echo "==> 安装 Node.js 20 LTS（better-sqlite3 需要）"
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
apt install -y nodejs

echo "==> 安装原生模块编译工具链 + git"
apt install -y build-essential python3 git

echo "==> 安装 Nginx"
apt install -y nginx

echo "==> 安装 PM2（全局）"
npm install -g pm2

echo "==> 安装 certbot（HTTPS 证书）"
apt install -y certbot python3-certbot-nginx

echo ""
echo "✅ 环境就绪："
echo "   node  $(node -v)"
echo "   npm   $(npm -v)"
echo "   pm2   $(pm2 -v)"
echo "   nginx $(nginx -v 2>&1)"
echo ""
echo "下一步见 docs/部署手册.md 第 2 步（拉代码）。"
