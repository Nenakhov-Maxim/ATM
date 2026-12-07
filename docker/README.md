
# ATM — Docker

## Сервисы

- `db` — PostgreSQL 16.15
- `web` — Django + Gunicorn
- `nginx` — HTTP и статические файлы

Пока не включены: Daphne, WebSocket и обработка видео.

## 1. Подготовка окружения

Из корня проекта:

```bash
cp .env.db.example .env.db.local
cp .env.docker.example .env.docker.local
```

Указать уникальный `DJANGO_SECRET_KEY` и согласованные пароли PostgreSQL в обоих файлах.

Не использовать производственные секреты в локальном окружении.

## 2. Сборка

```bash
docker compose --env-file .env.db.local build web
```

## 3. Запуск PostgreSQL

```bash
docker compose --env-file .env.db.local up -d db
```

## 4. Подготовка базы данных

Для новой пустой базы:

```bash
docker compose --env-file .env.db.local run --rm --no-deps web python manage.py migrate
```

При восстановлении из резервной копии сначала восстановить базу отдельно, затем проверить миграции.

Не запускать миграции автоматически при каждом старте контейнера.

## 5. Запуск приложения

```bash
docker compose --env-file .env.db.local up -d
```

После запуска приложение доступно по адресу:

http://127.0.0.1:8001/login/

Статические файлы собираются автоматически перед запуском Gunicorn.

## 6. Проверки

```bash
docker compose --env-file .env.db.local ps
docker compose --env-file .env.db.local logs --tail=50 web
```

Проверить миграции:

```bash
docker compose --env-file .env.db.local exec web python manage.py migrate --check
```

## 7. Остановка

```bash
docker compose --env-file .env.db.local down
```

Не использовать `down -v` без отдельного резервного копирования: это может удалить том PostgreSQL с данными.

## 8. Безопасность

- `.env.db.local` и `.env.docker.local` не добавлять в Git
- Дампы производственной базы не включать в Docker-образ
- Для продакшена использовать отдельные секреты и `DJANGO_DEBUG=False`
- Перед обновлениями сохранять резервную копию PostgreSQL

