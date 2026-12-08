FROM python:3.12.3-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    PATH="/opt/venv/bin:$PATH"

COPY --from=ghcr.io/astral-sh/uv:0.9.18 /uv /uvx /bin/

WORKDIR /app

# Устанавливаем Python-зависимости
COPY pyproject.toml uv.lock ./

RUN uv sync --frozen --no-dev --no-install-project --no-cache

# Копируем исходный код
COPY . .

# Создаём непривилегированного пользователя
RUN groupadd --gid 10001 atm \
    && useradd --uid 10001 --gid atm --create-home atm \
    && mkdir -p /app/staticfiles /app/excel_files \
    && chown -R atm:atm /app/staticfiles /app/excel_files

# Запускаем приложение без root
USER atm

EXPOSE 8000

CMD ["gunicorn", "app.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "2", "--access-logfile", "-", "--error-logfile", "-"]
