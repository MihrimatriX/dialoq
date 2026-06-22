export const getRoomWebRtcHtml = (
  roomId: string,
  mySocketId: string,
): string => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Room Audio</title>
</head>
<body>
  <div id="audioContainer"></div>
  <script>
    const roomId = "${roomId}";
    const mySocketId = "${mySocketId}";

    const rtcConfig = {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' }
      ]
    };

  const audioContainer = document.getElementById('audioContainer');
  const peers = new Map();
  let localStream = null;
  let isSpeaker = false;
  let currentSpeakers = [];

  function post(type, payload = {}) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type, ...payload }));
  }

  window.setSpeakerMode = async (speaker) => {
    isSpeaker = speaker;
    if (speaker) {
      try {
        if (!localStream) {
          localStream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true },
            video: false
          });
        }
        localStream.getAudioTracks().forEach(track => { track.enabled = true; });
        post('room-audio-ready');
      } catch (err) {
        post('room-error', { message: err.message });
      }
    } else if (localStream) {
      localStream.getTracks().forEach(track => track.stop());
      localStream = null;
      for (const peerId of [...peers.keys()]) {
        cleanupPeer(peerId);
      }
    }
  };

  window.setMuted = (muted) => {
    if (localStream) {
      localStream.getAudioTracks().forEach(track => { track.enabled = !muted; });
    }
  };

  window.updateSpeakers = async (speakers) => {
    currentSpeakers = speakers || [];
    const amSpeaker = currentSpeakers.some(s => s.id === mySocketId);
    if (amSpeaker !== isSpeaker) {
      await window.setSpeakerMode(amSpeaker);
    }
    await syncPeerConnections();
  };

  window.handleRoomSignal = async ({ senderId, signal }) => {
    let pc = peers.get(senderId);

    if (!pc && signal.type === 'offer') {
      pc = createPeerConnection(senderId, false);
    }
    if (!pc) return;

    try {
      if (signal.type === 'offer') {
        await pc.setRemoteDescriptionSafe(signal.sdp);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        post('room-webrtc-signal', {
          roomId,
          targetId: senderId,
          signal: { type: 'answer', sdp: answer }
        });
      } else if (signal.type === 'answer') {
        await pc.setRemoteDescriptionSafe(signal.sdp);
      } else if (signal.type === 'candidate') {
        await pc.addCandidateSafe(signal.candidate);
      }
    } catch (err) {
      console.error('Room signal error', err);
    }
  };

  function createPeerConnection(peerId, isInitiator) {
    const pc = new RTCPeerConnection(rtcConfig);
    pc.pendingCandidates = [];
    peers.set(peerId, pc);

    async function flushPeerCandidates() {
      const queued = pc.pendingCandidates.splice(0);
      for (const candidate of queued) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (err) {
          console.warn('Queued room ICE skipped:', err.message);
        }
      }
    }

    async function setRemoteDescriptionSafe(description) {
      await pc.setRemoteDescription(new RTCSessionDescription(description));
      await flushPeerCandidates();
    }

    async function addCandidateSafe(candidate) {
      if (!candidate) return;
      if (!pc.remoteDescription) {
        pc.pendingCandidates.push(candidate);
        return;
      }
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
    }

    pc.setRemoteDescriptionSafe = setRemoteDescriptionSafe;
    pc.addCandidateSafe = addCandidateSafe;

    if (isSpeaker && localStream) {
      localStream.getTracks().forEach(track => pc.addTrack(track, localStream));
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        post('room-webrtc-signal', {
          roomId,
          targetId: peerId,
          signal: { type: 'candidate', candidate: event.candidate }
        });
      }
    };

    pc.ontrack = (event) => {
      let audioEl = document.getElementById('audio-' + peerId);
      if (!audioEl) {
        audioEl = document.createElement('audio');
        audioEl.id = 'audio-' + peerId;
        audioEl.autoplay = true;
        audioEl.playsInline = true;
        audioEl.style.display = 'none';
        audioContainer.appendChild(audioEl);
      }
      audioEl.srcObject = event.streams[0];
      audioEl.play().catch(() => {});
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        cleanupPeer(peerId);
      }
    };

    if (isInitiator) {
      pc.createOffer()
        .then(offer => pc.setLocalDescription(offer))
        .then(() => {
          post('room-webrtc-signal', {
            roomId,
            targetId: peerId,
            signal: { type: 'offer', sdp: pc.localDescription }
          });
        })
        .catch(err => console.error('Offer failed', err));
    }

    return pc;
  }

  async function syncPeerConnections() {
    for (const [peerId] of peers.entries()) {
      const stillSpeaker = currentSpeakers.some(s => s.id === peerId);
      if (!stillSpeaker) cleanupPeer(peerId);
    }

    for (const speaker of currentSpeakers) {
      if (speaker.id === mySocketId) continue;
      if (!peers.has(speaker.id)) {
        const isInitiator = isSpeaker || (mySocketId > speaker.id);
        createPeerConnection(speaker.id, isInitiator);
      }
    }
  }

  function cleanupPeer(peerId) {
    const pc = peers.get(peerId);
    if (pc) {
      pc.close();
      peers.delete(peerId);
    }
    const audioEl = document.getElementById('audio-' + peerId);
    if (audioEl) audioEl.remove();
  }

  post('room-webview-ready');
  </script>
</body>
</html>
`;
