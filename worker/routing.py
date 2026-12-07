import os

from django.urls import path

from .task_feed import ShiftTaskFeedConsumer


ws_urlpatterns = [
    path(
        'ws/task-transfer/<str:line_name>',
        ShiftTaskFeedConsumer.as_asgi(),
    ),
]

# Видеообработка включена по умолчанию.
# В Docker на текущем этапе отключается через ENABLE_VIDEO_WS=False.
if os.environ.get('ENABLE_VIDEO_WS', 'True').lower() in ('true', '1', 'yes'):
    from .consumers import ObjectDetectionConsumer

    ws_urlpatterns.append(
        path('ws/video/', ObjectDetectionConsumer.as_asgi())
    )
