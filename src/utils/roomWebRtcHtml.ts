import { toScriptLiteral } from "../components/AudioBridge.types";
import { getIceServers } from "./iceServers";

/**
 * Multi-party room audio as a mesh between speakers plus one receive-only
 * link from every listener to every speaker.
 *
 * Who sends the offer is fixed per pair so both sides never offer at once:
 *   listener -> speaker : the listener (speakers don't track listeners)
 *   speaker  <-> speaker: the side with the larger socket id
 * Every connection carries a session id (sid). When either side's role
 * changes the link is torn down with a `bye` and renegotiated, and signals
 * from an older session are ignored.
 *
 * Messages to the app: room-webrtc-signal, room-audio-ready,
 * room-audio-stopped, room-peers, room-error.
 */
export const getRoomWebRtcHtml = (roomId: string, mySocketId: string): string => `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Vadiden Room Audio</title>
</head>
<body>
  <div id="audioContainer"></div>
  <script>
    var CONFIG = ${toScriptLiteral({ roomId, me: mySocketId, iceServers: getIceServers() })};
    var MAX_RETRIES = 3;
    var CONNECT_TIMEOUT_MS = 15000;
    var peers = new Map();
    var retries = new Map();
    var speakers = [];
    var members = [];
    var amSpeaker = false;
    var localStream = null;
    var streamPromise = null;
    var muted = false;
    var chain = Promise.resolve();

    function post(type, payload) {
      var message = Object.assign({ type: type }, payload || {});
      window.ReactNativeWebView.postMessage(JSON.stringify(message));
    }

    function send(targetId, signal) {
      post('room-webrtc-signal', { roomId: CONFIG.roomId, targetId: targetId, signal: signal });
    }

    function errorMessage(err) {
      return err && err.message ? err.message : String(err);
    }

    function enqueue(task) {
      chain = chain.then(task).catch(function (err) {
        post('room-error', { message: errorMessage(err) });
      });
      return chain;
    }

    function newSid() {
      return Math.random().toString(36).slice(2) + Date.now().toString(36);
    }

    var isSpeakerId = function (id) { return speakers.indexOf(id) !== -1; };
    var signatureFor = function (id) { return (amSpeaker ? 'S' : 'L') + (isSpeakerId(id) ? 'S' : 'L'); };

    function iAmInitiator(peerId) {
      if (!amSpeaker) return true;
      if (!isSpeakerId(peerId)) return false;
      return CONFIG.me > peerId;
    }

    function wanted(peerId) {
      if (members.indexOf(peerId) === -1) return false;
      return isSpeakerId(peerId) || amSpeaker;
    }

    function applyMute() {
      if (localStream) {
        localStream.getAudioTracks().forEach(function (t) { t.enabled = !muted; });
      }
    }

    function ensureLocalStream() {
      if (localStream) return Promise.resolve(localStream);
      if (!streamPromise) {
        streamPromise = navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false
        }).then(function (stream) {
          if (!amSpeaker) {
            stream.getTracks().forEach(function (t) { t.stop(); });
            streamPromise = null;
            return null;
          }
          localStream = stream;
          applyMute();
          post('room-audio-ready');
          return stream;
        }).catch(function (err) {
          streamPromise = null;
          post('room-error', { message: 'Mikrofon açılamadı: ' + errorMessage(err) });
          return null;
        });
      }
      return streamPromise;
    }

    function releaseLocalStream() {
      if (localStream) {
        localStream.getTracks().forEach(function (t) { t.stop(); });
        post('room-audio-stopped');
      }
      localStream = null;
      streamPromise = null;
    }

    function reportPeers() {
      var connected = 0;
      peers.forEach(function (entry) { if (entry.connected) connected++; });
      var expected = speakers.filter(function (id) { return id !== CONFIG.me; }).length;
      post('room-peers', { connected: connected, expected: expected, total: peers.size });
    }

    function closePeer(peerId, notify) {
      var entry = peers.get(peerId);
      if (!entry) return;
      peers.delete(peerId);
      if (entry.disconnectTimer) clearTimeout(entry.disconnectTimer);
      clearTimeout(entry.watchdog);
      if (notify) send(peerId, { type: 'bye', sid: entry.sid });
      try { entry.pc.close(); } catch (e) {}
      var audio = document.getElementById('audio-' + peerId);
      if (audio) audio.remove();
      reportPeers();
    }

    function handleBrokenPeer(peerId, entry) {
      if (peers.get(peerId) !== entry) return;
      closePeer(peerId, true);
      var count = (retries.get(peerId) || 0) + 1;
      retries.set(peerId, count);
      if (count <= MAX_RETRIES) {
        setTimeout(function () { enqueue(sync); }, 500 * count);
      }
    }

    function createPeer(peerId, sid, initiating) {
      var pc = new RTCPeerConnection({ iceServers: CONFIG.iceServers });
      var entry = { pc: pc, sid: sid, signature: signatureFor(peerId), pending: [], connected: false, disconnectTimer: null, watchdog: null };
      peers.set(peerId, entry);
      // A link that never comes up (lost offer, stale role view) is rebuilt.
      entry.watchdog = setTimeout(function () {
        if (!entry.connected) handleBrokenPeer(peerId, entry);
      }, CONNECT_TIMEOUT_MS);

      if (amSpeaker && localStream) {
        localStream.getTracks().forEach(function (t) { pc.addTrack(t, localStream); });
      } else if (initiating) {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      }

      pc.onicecandidate = function (event) {
        if (event.candidate) send(peerId, { type: 'candidate', sid: sid, candidate: event.candidate });
      };

      pc.ontrack = function (event) {
        var audio = document.getElementById('audio-' + peerId);
        if (!audio) {
          audio = document.createElement('audio');
          audio.id = 'audio-' + peerId;
          audio.autoplay = true;
          audio.playsInline = true;
          document.getElementById('audioContainer').appendChild(audio);
        }
        audio.srcObject = event.streams[0] || new MediaStream([event.track]);
        audio.play().catch(function () {});
      };

      pc.onconnectionstatechange = function () {
        if (peers.get(peerId) !== entry) return;
        var state = pc.connectionState;
        if (state === 'connected') {
          entry.connected = true;
          clearTimeout(entry.watchdog);
          retries.delete(peerId);
          if (entry.disconnectTimer) { clearTimeout(entry.disconnectTimer); entry.disconnectTimer = null; }
        } else if (state === 'disconnected') {
          entry.connected = false;
          entry.disconnectTimer = setTimeout(function () { handleBrokenPeer(peerId, entry); }, 5000);
        } else if (state === 'failed') {
          entry.connected = false;
          handleBrokenPeer(peerId, entry);
        }
        reportPeers();
      };

      return entry;
    }

    async function startOffer(peerId) {
      var sid = newSid();
      var entry = createPeer(peerId, sid, true);
      await entry.pc.setLocalDescription(await entry.pc.createOffer());
      if (peers.get(peerId) !== entry) return;
      send(peerId, { type: 'offer', sid: sid, sdp: entry.pc.localDescription });
    }

    async function sync() {
      if (amSpeaker) await ensureLocalStream();
      peers.forEach(function (entry, peerId) {
        if (!wanted(peerId) || entry.signature !== signatureFor(peerId)) closePeer(peerId, true);
      });
      for (var i = 0; i < speakers.length; i++) {
        var id = speakers[i];
        if (id === CONFIG.me || peers.has(id)) continue;
        if ((retries.get(id) || 0) > MAX_RETRIES) continue;
        if (iAmInitiator(id)) await startOffer(id);
      }
      reportPeers();
    }

    async function flushCandidates(entry) {
      var queued = entry.pending.splice(0);
      for (var i = 0; i < queued.length; i++) {
        try { await entry.pc.addIceCandidate(queued[i]); } catch (e) { /* stale */ }
      }
    }

    async function handleSignal(senderId, signal) {
      if (!signal || !signal.sid) return;
      if (signal.type === 'offer') {
        if (amSpeaker) await ensureLocalStream();
        closePeer(senderId, false);
        var fresh = createPeer(senderId, signal.sid, false);
        await fresh.pc.setRemoteDescription(signal.sdp);
        await flushCandidates(fresh);
        await fresh.pc.setLocalDescription(await fresh.pc.createAnswer());
        send(senderId, { type: 'answer', sid: signal.sid, sdp: fresh.pc.localDescription });
        return;
      }

      var entry = peers.get(senderId);
      if (!entry || entry.sid !== signal.sid) return;

      if (signal.type === 'answer') {
        if (entry.pc.signalingState !== 'have-local-offer') return;
        await entry.pc.setRemoteDescription(signal.sdp);
        await flushCandidates(entry);
      } else if (signal.type === 'candidate' && signal.candidate) {
        if (!entry.pc.remoteDescription) {
          entry.pending.push(signal.candidate);
        } else {
          try { await entry.pc.addIceCandidate(signal.candidate); } catch (e) { /* stale */ }
        }
      } else if (signal.type === 'bye') {
        closePeer(senderId, false);
        await sync();
      }
    }

    window.updateRoom = function (state) {
      return enqueue(async function () {
        speakers = state.speakers || [];
        members = state.members || [];
        var nowSpeaker = isSpeakerId(CONFIG.me);
        if (nowSpeaker !== amSpeaker) {
          amSpeaker = nowSpeaker;
          retries.clear();
          Array.from(peers.keys()).forEach(function (id) { closePeer(id, true); });
          if (!amSpeaker) releaseLocalStream();
        }
        await sync();
      });
    };

    window.handleRoomSignal = function (message) {
      return enqueue(function () { return handleSignal(message.senderId, message.signal); });
    };

    window.setMuted = function (value) {
      muted = !!value;
      applyMute();
    };

    window.addEventListener('beforeunload', function () {
      releaseLocalStream();
      peers.forEach(function (entry) { try { entry.pc.close(); } catch (e) {} });
    });

    post('__ready');
  </script>
</body>
</html>`;
