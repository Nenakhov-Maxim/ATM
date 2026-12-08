import os

from django.urls import path

from .task_feed import ShiftTaskFeedConsumer


ws_urlpatterns = [
    path(
        'ws/task-transfer/<str:line_name>',
        ShiftTaskFeedConsumer.as_asgi(),
    ),
]

# Видеообработка отключена по умолчанию.
# Для включения требуется ENABLE_VIDEO_WS=True
# и установка зависимостей OpenCV / Ultralytics.
if os.environ.get('ENABLE_VIDEO_WS', 'False').lower() in ('true', '1', 'yes'):
    from .consumers import ObjectDetectionConsumer

    ws_urlpatterns.append(
        path('ws/video/', ObjectDetectionConsumer.as_asgi())
    )
