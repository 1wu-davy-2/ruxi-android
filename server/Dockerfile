# 多阶段构建：Node 构建前端 → Python 运行时同时托管 API 与静态页
# 国内服务器可通过 build args 切换镜像源，默认仍走官方源。

FROM node:22-alpine AS web
ARG NPM_REGISTRY=https://registry.npmjs.org
WORKDIR /web
COPY web/package.json web/package-lock.json* ./
RUN npm config set registry "$NPM_REGISTRY" \
    && (npm install --no-audit --no-fund \
        || npm install --no-audit --no-fund --registry=https://registry.npmjs.org)
COPY web/ ./
RUN npm run build

FROM node:22-alpine AS react
ARG NPM_REGISTRY=https://registry.npmjs.org
WORKDIR /react
COPY webapp/package.json webapp/package-lock.json* ./
RUN npm config set registry "$NPM_REGISTRY" \
    && (npm ci --no-audit --no-fund \
        || npm install --no-audit --no-fund --registry=https://registry.npmjs.org)
COPY webapp/ ./
RUN npm run build

FROM python:3.12-slim AS runtime
ARG PIP_INDEX_URL=https://pypi.org/simple
# 只有显式给了才追加；默认不挂官方源，避免部分网络下 files.pythonhosted.org 超时
ARG PIP_EXTRA_INDEX_URL=
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app
COPY server/requirements.txt ./
RUN if [ -n "$PIP_EXTRA_INDEX_URL" ]; then \
        pip install --no-cache-dir --retries 5 --timeout 60 \
            --index-url "$PIP_INDEX_URL" \
            --extra-index-url "$PIP_EXTRA_INDEX_URL" \
            -r requirements.txt; \
    else \
        pip install --no-cache-dir --retries 5 --timeout 60 \
            --index-url "$PIP_INDEX_URL" \
            -r requirements.txt; \
    fi
COPY server/app ./app
# 迁移 SQL 随镜像发布，应用启动时由 app.migrations_runner 自动执行
COPY server/db ./db
COPY --from=web /web/dist ./static
COPY --from=react /react/dist ./static/app

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import urllib.request;urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4)"

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers"]
