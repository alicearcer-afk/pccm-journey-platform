#!/usr/bin/env bash
# PCCM 患者全周期生命旅程共创平台 — 阿里云服务器一键增量更新脚本
# 依赖本机已配置免密 SSH 公钥；不含任何明文密码。
set -euo pipefail

SERVER="${PCCM_ALIYUN_HOST:-root@39.96.61.209}"
REMOTE_DIR="/opt/pccm-journey-platform"
ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo ">>> [1/3] 本地构建前端生产包..."
cd "$ROOT_DIR/frontend"
npm run build

echo ">>> [2/3] 打包并同步后端与前端产物至 $SERVER ..."
cd "$ROOT_DIR"
COPYFILE_DISABLE=1 tar czf - \
  --exclude='backend/__pycache__' \
  --exclude='backend/*.db' \
  --exclude='backend/mac_vision_ocr' \
  --exclude='backend/mac_vision_ocr.swift' \
  backend frontend/dist \
  | ssh -o StrictHostKeyChecking=no "$SERVER" "tar xzf - -C $REMOTE_DIR && chown -R root:root $REMOTE_DIR"

echo ">>> [3/3] 重启后端服务并校验健康状态..."
ssh -o StrictHostKeyChecking=no "$SERVER" "systemctl restart pccm-journey && sleep 2 && systemctl is-active pccm-journey && curl -sS -m 5 http://127.0.0.1:8018/api/health && echo ''"
echo ">>> 更新完成！访问地址：http://39.96.61.209"
