import { toScriptLiteral } from "../components/AudioBridge.types";
import { getIceServers } from "./iceServers";

interface CallHtmlOptions {
  callRoomId: string;
  partnerId: string;
  isInitiator: boolean;
}

/**
 * 1-to-1 audio page. Handshake: each side announces `ready` once its
 * RTCPeerConnection exists; the initiator answers the first `ready` with an
 * offer. Signals that arrive while the microphone is still opening are queued
 * and processed strictly in order.
 *
 * Messages to the app: webrtc-signal, audio-connected, audio-disconnected,
 * audio-failed, mic-error, webrtc-error (non-fatal).
 */
export const getCallWebRtcHtml = ({ callRoomId, partnerId, isInitiator }: CallHtmlOptions): string => `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Vadiden Call Audio</title>
</head>
<body>
  <audio id="remoteAudio" autoplay playsinline></audio>
  <script>
    var CONFIG = ${toScriptLiteral({ callRoomId, partnerId, isInitiator, iceServers: getIceServers() })};
    var pc = null;
    var localStream = null;
    var muted = false;
    var offerSent = false;
    var pendingCandidates = [];
    var earlySignals = [];
    var chain = Promise.resolve();

    function post(type, payload) {
      var message = Object.assign({ type: type }, payload || {});
      window.ReactNativeWebView.postMessage(JSON.stringify(message));
    }

    function send(signal) {
      post('webrtc-signal', { callRoomId: CONFIG.callRoomId, targetId: CONFIG.partnerId, signal: signal });
    }

    function errorMessage(err) {
      return err && err.message ? err.message : String(err);
    }

    function enqueue(task) {
      chain = chain.then(task).catch(function (err) {
        post('webrtc-error', { message: errorMessage(err) });
      });
    }

    async function flushCandidates() {
      var queued = pendingCandidates.splice(0);
      for (var i = 0; i < queued.length; i++) {
        try { await pc.addIceCandidate(queued[i]); } catch (e) { /* stale candidate */ }
      }
    }

    async function handleSignal(signal) {
      if (!signal || !pc) return;
      if (signal.type === 'ready') {
        if (!CONFIG.isInitiator) {
          send({ type: 'ready' });
        } else if (!offerSent) {
          offerSent = true;
          await pc.setLocalDescription(await pc.createOffer());
          send({ type: 'offer', sdp: pc.localDescription });
        }
      } else if (signal.type === 'offer') {
        await pc.setRemoteDescription(signal.sdp);
        await flushCandidates();
        await pc.setLocalDescription(await pc.createAnswer());
        send({ type: 'answer', sdp: pc.localDescription });
      } else if (signal.type === 'answer') {
        if (pc.signalingState !== 'have-local-offer') return;
        await pc.setRemoteDescription(signal.sdp);
        await flushCandidates();
      } else if (signal.type === 'candidate' && signal.candidate) {
        if (!pc.remoteDescription) {
          pendingCandidates.push(signal.candidate);
        } else {
          try { await pc.addIceCandidate(signal.candidate); } catch (e) { /* stale candidate */ }
        }
      }
    }

    window.setMuted = function (value) {
      muted = !!value;
      if (localStream) {
        localStream.getAudioTracks().forEach(function (track) { track.enabled = !muted; });
      }
    };

    window.handleRemoteSignal = function (message) {
      if (!pc) { earlySignals.push(message); return; }
      enqueue(function () { return handleSignal(message.signal); });
    };

    function reportState(state) {
      if (state === 'connected') post('audio-connected');
      else if (state === 'disconnected') post('audio-disconnected');
      else if (state === 'failed') post('audio-failed');
    }

    async function init() {
      try {
        localStream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false
        });
      } catch (err) {
        // Keep going without a microphone so the user can at least listen.
        post('mic-error', { message: errorMessage(err) });
      }

      pc = new RTCPeerConnection({ iceServers: CONFIG.iceServers });
      if (localStream) {
        window.setMuted(muted);
        localStream.getTracks().forEach(function (track) { pc.addTrack(track, localStream); });
      } else {
        pc.addTransceiver('audio', { direction: 'recvonly' });
      }

      pc.onicecandidate = function (event) {
        if (event.candidate) send({ type: 'candidate', candidate: event.candidate });
      };
      pc.ontrack = function (event) {
        var audio = document.getElementById('remoteAudio');
        audio.srcObject = event.streams[0] || new MediaStream([event.track]);
        audio.play().catch(function () {});
      };
      pc.onconnectionstatechange = function () { reportState(pc.connectionState); };
      // Older Android WebViews only expose ICE state.
      pc.oniceconnectionstatechange = function () {
        var s = pc.iceConnectionState;
        if (s === 'connected' || s === 'completed') reportState('connected');
        else if (s === 'failed') reportState('failed');
      };

      earlySignals.splice(0).forEach(window.handleRemoteSignal);
      send({ type: 'ready' });
    }

    window.addEventListener('beforeunload', function () {
      if (localStream) localStream.getTracks().forEach(function (t) { t.stop(); });
      if (pc) pc.close();
    });

    post('__ready');
    init().catch(function (err) { post('webrtc-error', { message: errorMessage(err) }); });
  </script>
</body>
</html>`;
