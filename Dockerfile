FROM node:24-bookworm-slim AS codex
ARG CODEX_VERSION=0.166.0
RUN npm install --global --omit=dev @openai/codex@${CODEX_VERSION} \
    && codex --version

FROM python:3.13-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOME=/home/app \
    CODEX_HOME=/home/app/.codex \
    DROPMYINFO_CONTAINER=1
RUN apt-get update && apt-get install --yes --no-install-recommends ca-certificates libstdc++6 tesseract-ocr tesseract-ocr-kor tesseract-ocr-eng poppler-utils \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --gid 10001 app && useradd --uid 10001 --gid app --create-home app
COPY --from=codex /usr/local/bin/node /usr/local/bin/node
COPY --from=codex /usr/local/lib/node_modules/@openai /opt/codex/node_modules/@openai
RUN ln -s /opt/codex/node_modules/@openai/codex/bin/codex.js /usr/local/bin/codex \
    && mkdir -p /home/app/.codex && chown -R app:app /home/app
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY server.py lecture_provider.py document_ocr.py process_control.py dropmyinfo-map.html dropmyinfo-preview.html ./
USER app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/ready', timeout=3).close()"
CMD ["python", "server.py", "--host", "0.0.0.0", "--port", "8000"]
