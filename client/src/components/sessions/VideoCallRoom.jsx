import { useEffect, useRef, useState } from 'react';
import {
  ExternalE2EEKeyProvider,
  Room,
  RoomEvent,
  Track,
} from 'livekit-client';
import Button from '../common/Button';
import api from '../../api/axios';
import {
  assertBrowserE2eeSupport,
  deriveE2eeMaterial,
  exportPublicKeyBase64,
  generateEphemeralKeyPair,
  importPublicKeyBase64,
  zeroizeBytes,
} from '../../utils/videoE2ee';

function formatCountdown(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function VideoCallRoom({ sessionId, canJoin, endsAt }) {
  const [phase, setPhase] = useState('idle'); // idle | exchanging | verifying | connecting | connected | error
  const [error, setError] = useState('');
  const [safetyNumber, setSafetyNumber] = useState('');
  const [peerRole, setPeerRole] = useState('');
  const [exchangeId, setExchangeId] = useState('');
  const [waitingPeerConfirm, setWaitingPeerConfirm] = useState(false);

  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [screenEnabled, setScreenEnabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [messages, setMessages] = useState([]);
  const [remainingMs, setRemainingMs] = useState(0);

  const containerRef = useRef(null);
  const roomRef = useRef(null);
  const workerRef = useRef(null);
  const cleaningUpRef = useRef(false);
  const mediaKeyRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const pollRef = useRef(null);

  const cleanupCall = async ({ notifyLeave = false } = {}) => {
    if (cleaningUpRef.current) return;
    cleaningUpRef.current = true;
    try {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
      if (mediaKeyRef.current) {
        zeroizeBytes(mediaKeyRef.current);
        mediaKeyRef.current = null;
      }
      if (roomRef.current) {
        if (typeof roomRef.current.removeAllListeners === 'function') {
          roomRef.current.removeAllListeners();
        }
        if (typeof roomRef.current.disconnect === 'function') {
          try {
            await roomRef.current.disconnect();
          } catch {
            // ignore disconnect errors
          }
        }
        roomRef.current = null;
      }
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      if (notifyLeave) {
        try {
          await api.post(`/sessions/${sessionId}/video/leave`);
        } catch {
          // ignore leave errors
        }
      }
      setMessages([]);
      setSafetyNumber('');
      setExchangeId('');
      setWaitingPeerConfirm(false);
      setScreenEnabled(false);
    } finally {
      cleaningUpRef.current = false;
    }
  };

  useEffect(() => {
    return () => {
      cleanupCall({ notifyLeave: false });
    };
  }, [sessionId]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
      setIsFullscreen(Boolean(fsEl && fsEl === containerRef.current));
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isFullscreen && !document.fullscreenElement && !document.webkitFullscreenElement) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFullscreen]);

  const handleToggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl) {
      if (document.exitFullscreen) {
        await document.exitFullscreen().catch(() => setIsFullscreen(false));
      } else if (document.webkitExitFullscreen) {
        document.webkitExitFullscreen();
      } else {
        setIsFullscreen(false);
      }
      return;
    }

    if (isFullscreen) {
      setIsFullscreen(false);
      return;
    }

    if (el.requestFullscreen) {
      try {
        await el.requestFullscreen();
      } catch {
        setIsFullscreen(true);
      }
    } else if (el.webkitRequestFullscreen) {
      try {
        el.webkitRequestFullscreen();
      } catch {
        setIsFullscreen(true);
      }
    } else {
      // CSS overlay fallback for devices without Fullscreen API (e.g. iOS Safari)
      setIsFullscreen(true);
    }
  };

  useEffect(() => {
    if (phase !== 'connected' || !endsAt) return undefined;
    const endMs = new Date(endsAt).getTime();
    const update = () => {
      const diff = endMs - Date.now();
      setRemainingMs(Math.max(0, diff));
      if (diff <= 0) {
        cleanupCall({ notifyLeave: true });
        setPhase('idle');
        setError('Session time has ended.');
      }
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [phase, endsAt]);

  const connectWithVerifiedE2ee = async ({ url, token, mediaKeyBytes }) => {
    setPhase('connecting');
    const keyProvider = new ExternalE2EEKeyProvider();
    const worker = new Worker(
      new URL('livekit-client/e2ee-worker', import.meta.url),
      { type: 'module' }
    );
    workerRef.current = worker;
    const room = new Room({
      encryption: { keyProvider, worker },
    });
    roomRef.current = room;

    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === Track.Kind.Video && remoteVideoRef.current) {
        track.attach(remoteVideoRef.current);
      }
      if (track.kind === Track.Kind.Audio && remoteAudioRef.current) {
        track.attach(remoteAudioRef.current);
      }
    });

    room.on(RoomEvent.DataReceived, (payload) => {
      try {
        const text = new TextDecoder().decode(payload);
        setMessages((prev) => [
          ...prev,
          { id: `${Date.now()}_${Math.random()}`, sender: 'Peer', text },
        ]);
      } catch {
        // ignore malformed data
      }
    });

    room.on(RoomEvent.Disconnected, () => {
      cleanupCall({ notifyLeave: false });
      setPhase('idle');
    });

    await keyProvider.setKey(mediaKeyBytes.slice().buffer);
    zeroizeBytes(mediaKeyBytes);
    mediaKeyRef.current = null;
    await room.setE2EEEnabled(true);
    await room.connect(url, token);

    await room.localParticipant.setCameraEnabled(true);
    await room.localParticipant.setMicrophoneEnabled(true);

    const camPub = room.localParticipant.getTrackPublication(Track.Source.Camera);
    if (camPub?.track && localVideoRef.current) {
      camPub.track.attach(localVideoRef.current);
    }

    setMicEnabled(true);
    setCamEnabled(true);
    setPhase('connected');
  };

  const handleStartCall = async () => {
    setError('');
    try {
      assertBrowserE2eeSupport();
      setPhase('exchanging');

      const joinRes = await api.post(`/sessions/${sessionId}/video/join`, {});
      const { url, token, roomName, role } = joinRes.data;
      setPeerRole(role === 'teacher' ? 'Learner' : 'Tutor');

      const keyPair = await generateEphemeralKeyPair();
      const myPubBase64 = await exportPublicKeyBase64(keyPair.publicKey);

      const subRes = await api.post(`/sessions/${sessionId}/video/key-exchange`, {
        publicKey: myPubBase64,
      });
      const initialEx = subRes.data.exchange;
      setExchangeId(initialEx.exchangeId);

      const waitForBothKeys = () =>
        new Promise((resolve, reject) => {
          const check = async () => {
            try {
              const { data } = await api.get(`/sessions/${sessionId}/video/key-exchange`);
              const ex = data.exchange;
              if (ex.status === 'closed') {
                clearInterval(pollRef.current);
                reject(new Error('Key exchange was closed.'));
                return;
              }
              if (ex.teacherPublicKey && ex.learnerPublicKey) {
                clearInterval(pollRef.current);
                resolve(ex);
              }
            } catch (err) {
              clearInterval(pollRef.current);
              reject(err);
            }
          };
          if (initialEx.teacherPublicKey && initialEx.learnerPublicKey) {
            resolve(initialEx);
            return;
          }
          pollRef.current = setInterval(check, 1500);
        });

      const fullEx = await waitForBothKeys();
      const peerPubBase64 =
        role === 'teacher' ? fullEx.learnerPublicKey : fullEx.teacherPublicKey;
      const peerPubKey = await importPublicKeyBase64(peerPubBase64);

      const { mediaKeyBytes, safetyNumber: code } = await deriveE2eeMaterial({
        privateKey: keyPair.privateKey,
        peerPublicKey: peerPubKey,
        exchangeId: fullEx.exchangeId,
        roomName,
        teacherIdentity: fullEx.teacherIdentity,
        learnerIdentity: fullEx.learnerIdentity,
        teacherPublicKeyBase64: fullEx.teacherPublicKey,
        learnerPublicKeyBase64: fullEx.learnerPublicKey,
      });

      mediaKeyRef.current = mediaKeyBytes;
      setSafetyNumber(code);
      setPhase('verifying');

      // Store join info on ref for after verification
      roomRef.current = { pendingJoin: { url, token } };
    } catch (err) {
      await cleanupCall({ notifyLeave: false });
      setPhase('error');
      setError(err.response?.data?.error?.message || err.message || 'Could not start E2EE call.');
    }
  };

  const handleConfirmSafetyNumber = async () => {
    setError('');
    setWaitingPeerConfirm(true);
    try {
      const { data } = await api.post(`/sessions/${sessionId}/video/key-exchange/confirm`, {
        exchangeId,
      });

      const waitForVerified = () =>
        new Promise((resolve, reject) => {
          if (data.exchange.status === 'verified') {
            resolve(data.exchange);
            return;
          }
          pollRef.current = setInterval(async () => {
            try {
              const res = await api.get(`/sessions/${sessionId}/video/key-exchange`);
              if (res.data.exchange.status === 'verified') {
                clearInterval(pollRef.current);
                resolve(res.data.exchange);
              } else if (res.data.exchange.status === 'closed') {
                clearInterval(pollRef.current);
                reject(new Error('Verification aborted by peer.'));
              }
            } catch (err) {
              clearInterval(pollRef.current);
              reject(err);
            }
          }, 1500);
        });

      await waitForVerified();
      const pendingJoin = roomRef.current?.pendingJoin;
      const mediaKeyBytes = mediaKeyRef.current;
      if (!pendingJoin || !mediaKeyBytes) {
        throw new Error('Missing E2EE material');
      }
      await connectWithVerifiedE2ee({ ...pendingJoin, mediaKeyBytes });
    } catch (err) {
      await cleanupCall({ notifyLeave: false });
      setPhase('error');
      setError(err.response?.data?.error?.message || err.message || 'Verification failed.');
    }
  };

  const handleAbortVerification = async () => {
    try {
      await api.post(`/sessions/${sessionId}/video/key-exchange/abort`, {
        exchangeId,
      });
    } catch {
      // ignore abort errors
    }
    await cleanupCall({ notifyLeave: false });
    setPhase('idle');
    setError('Call aborted due to safety-number mismatch.');
  };

  const handleToggleMic = async () => {
    if (!roomRef.current?.localParticipant) return;
    const next = !micEnabled;
    await roomRef.current.localParticipant.setMicrophoneEnabled(next);
    setMicEnabled(next);
  };

  const handleToggleCam = async () => {
    if (!roomRef.current?.localParticipant) return;
    const next = !camEnabled;
    await roomRef.current.localParticipant.setCameraEnabled(next);
    setCamEnabled(next);
  };

  const handleToggleScreen = async () => {
    if (!roomRef.current?.localParticipant) return;
    try {
      const next = !screenEnabled;
      await roomRef.current.localParticipant.setScreenShareEnabled(next);
      setScreenEnabled(next);
    } catch (err) {
      setError(err.message || 'Screen sharing failed or was denied.');
    }
  };

  const handleSendChat = async (e) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text || !roomRef.current?.localParticipant) return;
    const bytes = new TextEncoder().encode(text);
    await roomRef.current.localParticipant.publishData(bytes, { reliable: true });
    setMessages((prev) => [...prev, { id: `${Date.now()}_me`, sender: 'You', text }]);
    setChatInput('');
  };

  if (!canJoin && phase === 'idle') {
    return null;
  }

  return (
    <div
      ref={containerRef}
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex h-screen w-screen flex-col justify-between gap-3 overflow-hidden bg-charcoal p-4 text-offwhite'
          : 'rounded-card border border-charcoal/15 bg-card p-5 space-y-4'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className={`text-base font-semibold ${isFullscreen ? 'text-offwhite' : 'text-charcoal'}`}>
            Private E2EE Video Call
          </h2>
          <p className={`text-xs ${isFullscreen ? 'text-offwhite/70' : 'text-charcoal/65'}`}>
            End-to-end encrypted peer-to-peer session (max 2 participants).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {phase === 'connected' && (
            <span className="rounded-full bg-charcoal px-3 py-1 text-xs font-semibold text-offwhite">
              Time left: {formatCountdown(remainingMs)}
            </span>
          )}
          <Button
            variant="outline"
            onClick={handleToggleFullscreen}
            aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'}
            className={isFullscreen ? 'border-offwhite/40 text-offwhite hover:bg-offwhite/10' : ''}
          >
            {isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
          </Button>
        </div>
      </div>

      {error && <p className="text-xs font-semibold text-accent">{error}</p>}

      {phase === 'idle' || phase === 'error' ? (
        <Button onClick={handleStartCall}>Join E2EE Video Call</Button>
      ) : null}

      {phase === 'exchanging' && (
        <p className="text-xs text-charcoal/75">
          Exchanging ephemeral ECDH keys with {peerRole || 'peer'}...
        </p>
      )}

      {phase === 'verifying' && (
        <div className="rounded-lg border border-line bg-card p-4 space-y-3">
          <p className="text-xs font-semibold text-ink">
            Compare this 15-character safety number with your {peerRole} out-of-band:
          </p>
          <p className="font-mono text-lg font-bold tracking-widest text-charcoal">
            {safetyNumber}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={handleConfirmSafetyNumber} disabled={waitingPeerConfirm}>
              {waitingPeerConfirm ? 'Waiting for peer...' : 'Confirm Safety Number'}
            </Button>
            <Button variant="outline" onClick={handleAbortVerification}>
              Mismatch / Abort
            </Button>
          </div>
        </div>
      )}

      {phase === 'connecting' && (
        <p className="text-xs text-charcoal/75">Enabling E2EE and connecting to LiveKit...</p>
      )}

      {phase === 'connected' && (
        <div className={isFullscreen ? 'flex min-h-0 flex-1 flex-col gap-3' : 'space-y-4'}>
          <div className={isFullscreen ? 'grid min-h-0 flex-1 gap-3 sm:grid-cols-2' : 'grid gap-3 sm:grid-cols-2'}>
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className={
                isFullscreen
                  ? 'h-full w-full rounded-lg bg-black object-contain'
                  : 'aspect-video w-full rounded-lg bg-charcoal object-cover'
              }
            />
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              className={
                isFullscreen
                  ? 'h-full w-full rounded-lg bg-black/80 object-contain'
                  : 'aspect-video w-full rounded-lg bg-charcoal/90 object-cover'
              }
            />
          </div>
          <audio ref={remoteAudioRef} autoPlay />

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={handleToggleMic}>
              {micEnabled ? 'Mute Mic' : 'Unmute Mic'}
            </Button>
            <Button variant="outline" onClick={handleToggleCam}>
              {camEnabled ? 'Turn Off Cam' : 'Turn On Cam'}
            </Button>
            <Button variant="outline" onClick={handleToggleScreen}>
              {screenEnabled ? 'Stop Share' : 'Share Screen'}
            </Button>
            <Button
              onClick={async () => {
                await cleanupCall({ notifyLeave: true });
                setPhase('idle');
              }}
            >
              Leave Call
            </Button>
          </div>

          <div className="rounded-lg border border-line bg-card p-3 space-y-2">
            <p className="text-xs font-semibold text-ink">Ephemeral In-Call Chat</p>
            <div className="max-h-32 overflow-y-auto space-y-1 text-xs">
              {messages.length === 0 ? (
                <p className="text-charcoal/50">No messages yet.</p>
              ) : (
                messages.map((m) => (
                  <p key={m.id}>
                    <span className="font-semibold">{m.sender}: </span>
                    {m.text}
                  </p>
                ))
              )}
            </div>
            <form onSubmit={handleSendChat} className="flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Encrypted message..."
                className="flex-1 rounded border border-charcoal/20 px-2.5 py-1 text-xs"
              />
              <Button type="submit">Send</Button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
