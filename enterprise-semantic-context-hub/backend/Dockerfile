FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /srv/semantic-hub

COPY pyproject.toml README.md ./
COPY app ./app

RUN pip install . \
    && groupadd --system semantic \
    && useradd --system --gid semantic --home-dir /srv/semantic-hub semantic \
    && chown -R semantic:semantic /srv/semantic-hub

USER semantic

EXPOSE 8098

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8098", "--proxy-headers"]

