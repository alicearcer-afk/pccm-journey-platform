# ==============================================================================
# Stage 1: 构建 React + Vite 前端静态包
# ==============================================================================
FROM node:20-slim AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ==============================================================================
# Stage 2: Python FastAPI + SQLite + A3 4K 渲染引擎统一生产容器
# ==============================================================================
FROM python:3.11-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=7860 \
    PCCM_DB_PATH=/tmp/pccm_journey.db \
    FRONTEND_DIST_DIR=/app/frontend/dist \
    COOKIE_SECURE=1 \
    DEMO_MODE=1

WORKDIR /app

# 安装中文字体（用于 4K A3 打印地图服务端合成，避免云端中文乱码）
RUN apt-get update && apt-get install -y --no-install-recommends \
    fonts-noto-cjk \
    && rm -rf /var/lib/apt/lists/*

COPY backend/requirements.txt /app/backend/requirements.txt
RUN pip install --no-cache-dir -r /app/backend/requirements.txt

COPY backend/*.py /app/backend/
COPY backend/RULES_MANUAL_V2.md backend/SWIMLANE_RULES_V2.md /app/backend/
COPY backend/a3_assets /app/backend/a3_assets
COPY --from=frontend-builder /app/frontend/dist /app/frontend/dist

RUN mkdir -p /data /tmp && chmod 777 /data /tmp

WORKDIR /app/backend
EXPOSE 7860

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-7860} --proxy-headers --forwarded-allow-ips=*"]
