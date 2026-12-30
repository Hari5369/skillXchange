import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Room, RoomEvent, Track } from 'livekit-client';
import PageShell from '../components/layout/PageShell';
import Button from '../components/common/Button';
import api from '../api/axios';

export default function TrialCall() {
  const [searchParams] = useSearchParams();
  const requestedSessionId = searchParams.get('sessionId') || '';

  const [checking, setChecking] = useState(true);
  const [access, setAccess] = useState(null); // { allowed, reason, sessionId, skillTitle, roomCode }
  const [state, setState] = useState('idle'); // idle | connecting | connected
  const [error, setError] = useState('');
  const [micEnabled, setMicEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [hasRemote, setHasRemote] = useState(false);

  const roomRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);

  const detachMedia = () => {
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
  };

  const leaveCall = async () => {
    const room = roomRef.current;
    roomRef.current = null;
    if (room) {
      try {
        await room.disconnect();
      } catch {
        // ignore disconnect errors
      }
    }
    detachMedia();
    setHasRemote(false);
    setMicEnabled(true);
    setCameraEnabled(true);
    setState('idle');
  };

  useEffect(() => {
    let active = true;
    const params = requestedSessionId ? { sessionId: requestedSessionId } : undefined;
    api
      .get('/trial-video/status', { params })
      .then((res) => {
        if (active) setAccess(res.data);
      })
      .catch((err) => {
        if (!active) return;
        const msg =
          err?.response?.data?.error?.message ||
          err?.response?.data?.message ||
          'Could not verify payment status for trial call.';
        setAccess({ allowed: false, reason: msg });
      })
      .finally(() => {
        if (active) setChecking(false);
      });

    return () => {
      active = false;
      const room = roomRef.current;
      roomRef.current = null;
      if (room) {
        room.disconnect().catch(() => {});
      }
    };
  }, [requestedSessionId]);

  const joinCall = async () => {
    setError('');
    setState('connecting');

    try {
      const payload = requestedSessionId
        ? { sessionId: requestedSessionId }
        : access?.sessionId
        ? { sessionId: access.sessionId }
        : {};
      const { data } = await api.post('/trial-video/join', payload);

      const room = new Room();
      roomRef.current = room;

      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === Track.Kind.Video && remoteVideoRef.current) {
          track.attach(remoteVideoRef.current);
          setHasRemote(true);
        }
        if (track.kind === Track.Kind.Audio && remoteAudioRef.current) {
          track.attach(remoteAudioRef.current);
        }
      });

      room.on(RoomEvent.TrackUnsubscribed, (track) => {
        if (track.kind === Track.Kind.Video) {
          track.detach();
          setHasRemote(false);
        }
        if (track.kind === Track.Kind.Audio) {
          track.detach();
        }
      });

      room.on(RoomEvent.ParticipantDisconnected, () => {
        setHasRemote(false);
      });

      room.on(RoomEvent.Disconnected, () => {
        detachMedia();
        setHasRemote(false);
        setState('idle');
      });

      await room.connect(data.url, data.token);
      await room.localParticipant.enableCameraAndMicrophone();

      const camPub = room.localParticipant.getTrackPublication(Track.Source.Camera);
      if (camPub?.videoTrack && localVideoRef.current) {
        camPub.videoTrack.attach(localVideoRef.current);
      }

      setMicEnabled(true);
      setCameraEnabled(true);
      setState('connected');
    } catch (err) {
      const msg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.message ||
        err?.message ||
        'Could not start trial video call.';
      setError(msg);
      await leaveCall();
    }
  };

  const toggleMic = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !micEnabled;
    await room.localParticipant.setMicrophoneEnabled(next);
    setMicEnabled(next);
  };

  const toggleCamera = async () => {
    const room = roomRef.current;
    if (!room) return;
    const next = !cameraEnabled;
    await room.localParticipant.setCameraEnabled(next);
    setCameraEnabled(next);
  };

  return (
    <PageShell>
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="rounded-card border border-charcoal/15 bg-offwhite p-6 space-y-4">
          <div>
            <h1 className="text-2xl font-semibold text-charcoal">Trial Video Call</h1>
            <p className="mt-1 text-sm text-charcoal/70">
              Unlocks automatically once a session payment is verified (test or live Razorpay).
              Available anytime for both participants of that paid session.
            </p>
          </div>

          {checking ? (
            <p className="text-sm text-charcoal/60">Checking payment status...</p>
          ) : !access?.allowed ? (
            <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <p className="font-semibold">Payment required</p>
              <p>{access?.reason || 'Complete a session payment first to unlock this call.'}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" to="/search">
                  Find a Mentor
                </Button>
                <Button variant="ghost" to="/sessions">
                  View My Sessions
                </Button>
              </div>
            </div>
          ) : state !== 'connected' ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
              <div className="text-sm text-emerald-900">
                <p className="font-semibold">Payment verified — Trial call unlocked</p>
                <p className="text-xs text-emerald-800">
                  Session: {access.skillTitle}
                </p>
              </div>
              <Button onClick={joinCall} loading={state === 'connecting'}>
                {state === 'connecting' ? 'Connecting...' : 'Start trial call'}
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm">
              <span className="text-emerald-900">
                Connected · <strong>{access.skillTitle}</strong>
              </span>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={toggleMic}>
                  {micEnabled ? 'Mute mic' : 'Unmute mic'}
                </Button>
                <Button variant="outline" onClick={toggleCamera}>
                  {cameraEnabled ? 'Turn off camera' : 'Turn on camera'}
                </Button>
                <Button variant="ghost" onClick={leaveCall}>
                  Leave call
                </Button>
              </div>
            </div>
          )}

          {error && <p className="text-sm font-semibold text-red-600">{error}</p>}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="relative aspect-video overflow-hidden rounded-lg bg-charcoal">
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className="h-full w-full object-cover"
              />
              <span className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">
                You {!cameraEnabled ? '(camera off)' : ''}
              </span>
            </div>

            <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-charcoal">
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className={`h-full w-full object-cover ${hasRemote ? '' : 'hidden'}`}
              />
              {!hasRemote && (
                <p className="px-4 text-center text-xs text-offwhite/70">
                  {state === 'connected'
                    ? 'Waiting for the other participant of this paid session to join...'
                    : 'Remote video will appear here.'}
                </p>
              )}
              <span className="absolute bottom-2 left-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">
                Other participant
              </span>
              <audio ref={remoteAudioRef} autoPlay />
            </div>
          </div>

          <div className="text-xs text-charcoal/60">
            <Link to="/sessions" className="underline hover:text-charcoal">
              Back to My Sessions
            </Link>
          </div>
        </div>
      </div>
    </PageShell>
  );
}
