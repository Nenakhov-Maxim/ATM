// ===== Task WebSocket =====
// Передача обновлений заданий и счетчиков, с автоматическим переподключением.

$(document).ready(function() {
  const personDepartments = document.querySelectorAll('.person-info__department');
  if (!personDepartments[1]) return;

  const shiftFilter = document.querySelector('.worker-shift-filter');
  if (!shiftFilter) return;

  const name_line = personDepartments[1].dataset.line;

  const selection = new URLSearchParams({
    production_date: shiftFilter.dataset.productionDate,
    shift: shiftFilter.dataset.shift,
  });

  const wsProtocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${wsProtocol}//${location.host}/ws/task-transfer/${name_line}?${selection}`;

  let socket_task = null;
  let reconnectTimer = null;
  let reconnectAttempts = 0;
  let pageClosing = false;
  let connectionLost = false;

  let refreshPending = false;
  let refreshing = false;

  async function refreshTasks() {
    if (
      !refreshPending ||
      refreshing ||
      document.querySelector('dialog[open]') ||
      document.activeElement?.matches('input, textarea, select')
    ) {
      return;
    }

    refreshing = true;

    if (
      window.pendingProductionCount &&
      await window.pendingProductionCount === false
    ) {
      refreshing = false;
      return;
    }

    location.reload();
  }

  const refreshTimer = setInterval(refreshTasks, 1000);

  function handleTaskMessage(event) {
    const data = JSON.parse(event.data);

    if (data.type === 'Welcome') {
      // Соединение принято сервером.

    } else if (data.type === 'tasks_changed') {
      refreshPending = true;
      refreshTasks();

    } else if (data.type === 'production_counter') {
      const card = document.querySelector(
        `.task-card-item[data-itemid="${data.content.task_id}"]`
      );

      const input = card?.querySelector(
        '.right-side__current-quantity__amount'
      );

      if (input && document.activeElement !== input) {
        input.value = data.content.total;
      }

      const checkbox = card?.querySelector('.automatic-vision-checkbox');

      if (checkbox && checkbox.checked !== data.content.sensor_true) {
        refreshPending = true;
        refreshTasks();
      }

    } else if (data.type === 'new_task') {
      ws_add_new_task(data['content']);

    } else if (data.type === 'change_task') {
      alert(
        `Статус задачи "${data['content']['task_name']}" № ${data['content']['id']} от ${data['content']['task_timedate_start']} изменен на "${data['content']['task_status']}"`
      );

      if (
        data['content']['task_status_id'] === 5 ||
        data['content']['task_status_id'] === 6
      ) {
        const taskCard = document.querySelector(
          `.task-card-item[data-itemId="${data['content']['id']}"]`
        );

        if (taskCard) {
          taskCard.remove();
        }
      }

    } else if (data.type === 'change_profile_amount') {
      const profile_now = data.content;

      const active_item = document.querySelector(
        '.task-card-item[data-category-id="3"]'
      );

      if (active_item) {
        const active_input = active_item.querySelector(
          '.right-side__current-quantity__amount'
        );

        if (active_input) {
          active_input.value = profile_now;
        }
      }

    } else if (data.type === 'change_sensor_state') {
      const active_item = document.querySelector(
        '.task-card-item[data-category-id="3"]'
      );

      if (active_item) {
        const checkbox = active_item.querySelector(
          '.automatic-vision-checkbox'
        );

        if (checkbox) {
          checkbox.checked = Boolean(data.content.sensor_true);
        }
      }

      location.reload();
    }
  }

  function connectWebSocket() {
    if (pageClosing) return;

    const socket = new WebSocket(wsUrl);
    socket_task = socket;

    socket.onopen = function() {
      if (connectionLost) {
        console.info('WebSocket: соединение успешно восстановлено');
      } else {
        console.info('WebSocket: соединение установлено');
      }

      reconnectAttempts = 0;


      // После каждого подключения сервер ожидает новое сообщение start.
      const currentTasks = {};

      document.querySelectorAll('.task-card-item').forEach(element => {
        currentTasks[element.dataset.itemid] = element.dataset.categoryId;
      });

      socket.send(JSON.stringify({
        message: 'start',
        task_list: currentTasks
      }));

      if (connectionLost) {
        connectionLost = false;

        // За время разрыва могли измениться задания.
        // Синхронизируем страницу, но не во время ввода данных
        // или открытого диалогового окна.
        refreshPending = true;
        refreshTasks();
      }
    };

    socket.onmessage = handleTaskMessage;

    socket.onclose = function() {
      if (pageClosing) return;

      connectionLost = true;

      const delay = Math.min(
        1000 * (2 ** reconnectAttempts),
        30000
      );

      reconnectAttempts = Math.min(reconnectAttempts + 1, 5);

      console.warn(
        `WebSocket отключён. Повторное подключение через ${delay} мс`
      );

      clearTimeout(reconnectTimer);
      reconnectTimer = setTimeout(connectWebSocket, delay);
    };

    socket.onerror = function(error) {
      console.error('Ошибка WebSocket:', error);
      // Переподключение выполняется в onclose.
    };
  }

  window.addEventListener('pagehide', () => {
    pageClosing = true;

    clearInterval(refreshTimer);
    clearTimeout(reconnectTimer);

    if (socket_task) {
      socket_task.close();
    }
  });

  // Первоначальное подключение.
  connectWebSocket();
});


// ===== Video WebSocket / WebRTC =====
// Передача видео через websocket
// (Необходимо раскомментить, как только подключу камеру!)

$(document).ready(function() {
  let list_task = document.querySelectorAll(
    '.task-card-item[data-category="Выполняется"]'
  );

  for (const task of list_task) {
    const task_id = task.dataset.itemid;

    if (task.dataset.video === 'True') {
      videoStream(task_id);
    } else {
      alert(
        'Автоматическое определение количества профиля для текущего типа недоступно. Пожалуйста, добавляйте вручную'
      );
    }
  }
});


// Видео поток

const enabled_task = document.querySelector(
  'div.task-card-item[data-category-id="3"]'
);

let videoElement;
let remoteVideoElement;
let callButton;
let hangupButton;
let checkboxAutoVision;
let localStream;
let peerConnection;

const serverUrl = 'ws://192.168.211.1/ws/video/';
// const serverUrl = 'ws://127.0.0.1:8000/ws/video/';

let ws;

if (enabled_task) {
  videoElement = enabled_task.querySelector('#localVideo');
  remoteVideoElement = enabled_task.querySelector('#remoteVideo');
  callButton = enabled_task.querySelector('#callButton');
  hangupButton = enabled_task.querySelector('#hangupButton');
  checkboxAutoVision = enabled_task.querySelector('.automatic-vision-checkbox');
}


async function videoStream() {
  if (!checkboxAutoVision || !callButton) {
    return;
  }

  if (checkboxAutoVision.checked) {
    alert(
      'В данный момент осуществляется автоматическое определение количества профиля'
    );
  } else {
    return;
  }

  try {
    try {
      localStream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: false
      });

      videoElement.srcObject = localStream;
      callButton.disabled = false;
      callButton.click();

    } catch (cameraError) {
      // Create synthetic video stream for testing
      const canvas = document.createElement('canvas');

      canvas.width = 320;
      canvas.height = 240;

      const ctx = canvas.getContext('2d');

      // Create a synthetic video stream
      const stream = canvas.captureStream(30);

      // Animate the canvas
      let frame = 0;

      const animate = () => {
        // Clear canvas
        ctx.fillStyle = '#000080';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Draw moving rectangle
        const x = (Math.sin(frame * 0.02) * 200) + 220;
        const y = (Math.cos(frame * 0.03) * 150) + 165;

        ctx.fillStyle = '#FF0000';
        ctx.fillRect(x, y, 100, 50);

        // Draw text
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '20px Arial';

        ctx.fillText(`Test Video Frame: ${frame}`, 50, 50);
        ctx.fillText('Synthetic Camera Feed', 50, 80);

        frame++;
        requestAnimationFrame(animate);
      };

      animate();

      localStream = stream;
      callButton.disabled = false;
      callButton.click();
    }

  } catch (e) {
    console.error('Error starting video:', e);
    alert('Error starting video: ' + e.message);
  }
}


if (callButton) {
  callButton.onclick = () => {
    callButton.disabled = true;
    hangupButton.disabled = false;

    // Инициализация WebSocket соединения
    ws = new WebSocket(serverUrl);

    ws.onopen = () => {
      // Отправляем предложение SDP на сервер
      createOfferAndSend();
    };

    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);

      if (message.type === 'answer') {
        // Получаем ответ SDP от сервера
        setRemoteDescription(message.sdp);

      } else if (message.type === 'candidate') {
        // Получаем ICE candidate
        addIceCandidate(message.candidate);

      } else if (message.type === 'detection_result') {
        // Обрабатываем результаты обнаружения объектов
        // TODO: Если требуется, отразить результаты на странице
      }
    };

    ws.onclose = () => {
    };

    ws.onerror = (error) => {
      console.error('WebSocket error:', error);
    };
  };
}

if (hangupButton) {
  hangupButton.onclick = () => {
    hangup();
  };
}


async function createPeerConnection() {
  // Configure comprehensive ICE servers for maximum compatibility
  const configuration = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' },
      { urls: 'stun:stun2.l.google.com:19302' },
      { urls: 'stun:stun3.l.google.com:19302' },
      { urls: 'stun:stun4.l.google.com:19302' },

      { urls: 'stun:stun.stunprotocol.org:3478' },
      { urls: 'stun:stun.voiparound.com' },
      { urls: 'stun:stun.voipbuster.com' },

      // Free TURN servers for relay (when STUN fails)
      {
        urls: 'turn:openrelay.metered.ca:80',
        username: 'openrelayproject',
        credential: 'openrelayproject'
      },
      {
        urls: 'turn:openrelay.metered.ca:443',
        username: 'openrelayproject',
        credential: 'openrelayproject'
      },
      {
        urls: 'turn:openrelay.metered.ca:443?transport=tcp',
        username: 'openrelayproject',
        credential: 'openrelayproject'
      }
    ]
  };

  peerConnection = new RTCPeerConnection(configuration);

  peerConnection.onicecandidate = (event) => {
    if (event.candidate) {
      sendIceCandidate(event.candidate);
    }
  };

  peerConnection.oniceconnectionstatechange = () => {
    if (peerConnection.iceConnectionState === 'failed') {
      console.error(
        'ICE connection failed - NAT traversal unsuccessful'
      );

    } else if (peerConnection.iceConnectionState === 'connected') {
      // Connected

    } else if (peerConnection.iceConnectionState === 'disconnected') {
      console.warn('ICE connection disconnected');
    }
  };

  peerConnection.onicegatheringstatechange = () => {
    if (peerConnection.iceGatheringState === 'complete') {
      // Gathering complete
    }
  };

  peerConnection.onconnectionstatechange = () => {
    if (peerConnection.connectionState === 'failed') {
      console.error('Peer connection failed completely');

    } else if (peerConnection.connectionState === 'connected') {
      // Connected
    }
  };

  peerConnection.ontrack = (event) => {
    if (event.track.kind === 'video') {
      // Display the processed video from server
      // remoteVideoElement.srcObject = event.streams[0];

      const profileType = remoteVideoElement.dataset.profiletype;

      const input_element = enabled_task.querySelector(
        '.right-side__current-quantity__amount'
      );

      remoteVideoElement.innerHTML =
        `<p>Ведется работа...</p>
         <p>Тип профиля: ${profileType}</p>
         <p>Для отмены снимите галочку с поля
         "Включить автоматическое распознование"</p>`;
    }
  };

  localStream.getTracks().forEach(track => {
    peerConnection.addTrack(track, localStream);
  });
}


async function createOfferAndSend() {
  await createPeerConnection();

  try {
    const offer = await peerConnection.createOffer();

    await peerConnection.setLocalDescription(offer);

    // Отправляем предложение SDP на сервер через WebSocket
    ws.send(JSON.stringify({
      type: 'offer',
      sdp: offer.sdp,
      task_id: enabled_task.dataset.itemid
    }));

  } catch (e) {
    console.error('createOffer error:', e);
  }
}


async function setRemoteDescription(sdp) {
  try {
    const remote_answer = {
      type: 'answer',
      sdp: sdp
    };

    await peerConnection.setRemoteDescription(remote_answer);

  } catch (e) {
    console.error('setRemoteDescription error:', e);
  }
}


async function addIceCandidate(candidate) {
  try {
    await peerConnection.addIceCandidate(candidate);

  } catch (e) {
    console.error('addIceCandidate error:', e);
  }
}


function sendIceCandidate(candidate) {
  const candidate_new = {
    'candidate': candidate.candidate,
    'foundation': candidate.foundation,
    'ip': candidate.address || candidate.ip,
    'port': candidate.port,
    'protocol': candidate.protocol,
    'type': candidate.type,
    'priority': candidate.priority,
    'component': candidate.component,
    'sdpMid': candidate.sdpMid,
    'sdpMLineIndex': candidate.sdpMLineIndex,
    'tcpType': candidate.tcpType
  };

  ws.send(JSON.stringify({
    type: 'candidate',
    candidate: candidate_new
  }));
}


function hangup() {
  if (peerConnection) {
    peerConnection.close();
    peerConnection = null;
  }

  if (localStream) {
    localStream.getTracks().forEach(track => track.stop());
    localStream = null;
  }

  if (ws) {
    ws.close();
    ws = null;
  }

  if (callButton) {
    callButton.disabled = false;
  }

  if (hangupButton) {
    hangupButton.disabled = true;
  }
}


// ===== Auto Vision Toggle =====
// Работа чекбокса "включить автоматическое распознование"

$(document).ready(function() {
  const auto_vision_checkbox = document.querySelectorAll(
    '.automatic-vision-checkbox[data-statusId="3"]'
  );

  const activeTask = document.querySelector(
    '.task-card-item[data-category-id="3"]'
  );

  if (!activeTask) {
    return;
  }

  for (const checkbox of auto_vision_checkbox) {
    const input_profile_amount = activeTask.querySelector(
      '.right-side__current-quantity__amount'
    );

    if (!input_profile_amount) {
      continue;
    }

    if (checkbox) {
      if (checkbox.checked) {
        input_profile_amount.disabled = true;

        if (callButton) {
          callButton.click();
        }

      } else {
        input_profile_amount.disabled = false;

        if (hangupButton) {
          hangupButton.click();
        }

        if (remoteVideoElement) {
          remoteVideoElement.innerHTML =
            `<p>Автоматическая фиксация выключена....</p>
             <p>Количество изготовленного профиля нужно вводить самостоятельно</p>
             <p>Для старта автоматической фиксации поставьте галочку
             в поле "Включить автоматическое распознование"</p>`;
        }
      }

      checkbox.addEventListener('change', async (event) => {
        const checked = checkbox.checked;
        checkbox.disabled = true;

        if (!checked) {
          if (remoteVideoElement) {
            remoteVideoElement.innerHTML =
              `<p>Автоматическая фиксация выключена....</p>
               <p>Количество изготовленного профиля нужно вводить самостоятельно</p>
               <p>Для старта автоматической фиксации поставьте галочку
               в поле "Включить автоматическое распознование"</p>`;
          }

          if (hangupButton) {
            hangupButton.click();
          }
        }

        const task_id = activeTask.dataset.itemid;

        try {
          const response = await fetch(
            `/change-task-automatic-vision/${task_id}/${checked}`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-CSRFToken': getCookie('csrftoken'),
                'Accept': 'application/json'
              },
              body: JSON.stringify({})
            }
          );

          const data = await response.json();

          if (!response.ok || data.status !== 'ok') {
            throw new Error(
              data.message ||
              'Не удалось изменить состояние автоматической фиксации'
            );
          } else {
            location.reload();
          }

          if (checked) {
            input_profile_amount.disabled = true;

            if (callButton) {
              callButton.click();
            }

          } else {
            input_profile_amount.disabled = false;
          }

        } catch (error) {
          checkbox.checked = !checked;
          input_profile_amount.disabled = !checked;

          alert(
            error.message ||
            'Ошибка переключения автоматической фиксации'
          );

        } finally {
          checkbox.disabled = false;
        }
      });

    } else {
      console.warn(
        'Element with class "automatic-vision-checkbox" not found'
      );
    }
  }
});
