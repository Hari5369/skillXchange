import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Room, RoomEvent, Track, VideoPresets } from 'livekit-client';
import PageShell from '../components/layout/PageShell';
import Button from '../components/common/Button';
import api from '../api/axios';

function formatElapsed(seconds) {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function MicIcon({ muted }) {
  return muted ? (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8M3 3l18 18" />
    </svg>
  ) : (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 10v2a7 7 0 0 1-14 0v-2M12 19v4M8 23h8" />
    </svg>
  );
}

function CameraIcon({ off }) {
  return off ? (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path strokeLinecap="round" strokeLinejoin="round" d="M16 16v1a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2m5.66 0H14a2 2 0 0 1 2 2v3.34l1 1L23 7v10M1 1l22 22" />
    </svg>
  ) : (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <polygon points="23 7 16 12 23 17 23 7" />
      <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
    </svg>
  );
}

function ScreenShareIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 21h8M12 17v4M12 13V7M9 10l3-3 3 3" />
    </svg>
  );
}

function LeaveIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path strokeLinecap="round" strokeLinejoin="round" d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-3.33-2.67m-2.67-3.34a19.79 19.79 0 0 1-3.07-8.63A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91M23 1L1 23" />
    </svg>
  );
}

function FullscreenIcon({ active }) {
  return active ? (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
    </svg>
  ) : (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
    </svg>
  );
}

export default function TrialCall() {
  const [searchParams] = useSearchParams();
  const requestedSessionId = searchParams.get('sessionId') || '';

  const [checking, setChecking] = useState(true);
  const [access, setAccess] = useState(null);
  const [state, setState] = useState('idle'); // idle | connecting | connected
  const [error, setError] = useState('');
  const [micEnabled, setMicEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [hasRemoteScreen, setHasRemoteScreen] = useState(false);
  const [hasRemoteParticipant, setHasRemoteParticipant] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const containerRef = useRef(null);
  const roomRef = useRef(null);
  const localVideoRef = useRef(null);
  const localScreenRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteScreenRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const localVideoTrackRef = useRef(null);
  const localScreenTrackRef = useRef(null);
  const remoteVideoTrackRef = useRef(null);
  const remoteScreenTrackRef = useRef(null);
  const remoteAudioTrackRef = useRef(null);

  const activeScreenShare = hasRemoteScreen || isScreenSharing;

  const attachTrack = (track, element) => {
    if (!track || !element) return;
    track.attach(element);
    if (typeof element.play === 'function') {
      element.play().catch(() => {});
    }
  };

  const detachTrack = (track, element) => {
    if (track && element && typeof track.detach === 'function') {
      track.detach(element);
    } else if (element) {
      element.srcObject = null;
    }
  };

  const detachMedia = () => {
    detachTrack(localVideoTrackRef.current, localVideoRef.current);
    detachTrack(localScreenTrackRef.current, localScreenRef.current);
    detachTrack(remoteVideoTrackRef.current, remoteVideoRef.current);
    detachTrack(remoteScreenTrackRef.current, remoteScreenRef.current);
    detachTrack(remoteAudioTrackRef.current, remoteAudioRef.current);
    localVideoTrackRef.current = null;
    localScreenTrackRef.current = null;
    remoteVideoTrackRef.current = null;
    remoteScreenTrackRef.current = null;
    remoteAudioTrackRef.current = null;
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
    setHasRemoteVideo(false);
    setHasRemoteScreen(false);
    setHasRemoteParticipant(false);
    setIsScreenSharing(false);
    setMicEnabled(true);
    setCameraEnabled(true);
    setElapsedSeconds(0);
    setState('idle');
  };

  useEffect(() => {
    if (state !== 'connected') return;
    const timer = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [state]);

  // Re-attach tracks whenever React mounts/switches video elements (initial connect or screen share layout toggle)
  useEffect(() => {
    if (state !== 'connected') return;
    attachTrack(localVideoTrackRef.current, localVideoRef.current);
    attachTrack(localScreenTrackRef.current, localScreenRef.current);
    attachTrack(remoteVideoTrackRef.current, remoteVideoRef.current);
    attachTrack(remoteScreenTrackRef.current, remoteScreenRef.current);
    attachTrack(remoteAudioTrackRef.current, remoteAudioRef.current);
  }, [state, activeScreenShare, hasRemoteVideo, hasRemoteScreen, isScreenSharing, cameraEnabled]);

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

  const toggleFullscreen = async () => {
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
      setIsFullscreen(true);
    }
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
          'Could not verify payment status for this call.';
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

      const room = new Room({
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: {
          resolution: VideoPresets.h720.resolution,
        },
        publishDefaults: {
          screenShareEncoding: {
            maxBitrate: 3_000_000,
            maxFramerate: 30,
          },
        },
      });
      roomRef.current = room;

      const handleRemoteTrackSubscribed = (track) => {
        setHasRemoteParticipant(true);
        if (track.kind === Track.Kind.Audio) {
          remoteAudioTrackRef.current = track;
          attachTrack(track, remoteAudioRef.current);
          return;
        }
        if (track.kind === Track.Kind.Video) {
          if (track.source === Track.Source.ScreenShare) {
            remoteScreenTrackRef.current = track;
            setHasRemoteScreen(true);
            attachTrack(track, remoteScreenRef.current);
          } else {
            remoteVideoTrackRef.current = track;
            setHasRemoteVideo(true);
            attachTrack(track, remoteVideoRef.current);
          }
        }
      };

      const handleRemoteTrackUnsubscribed = (track) => {
        if (track.source === Track.Source.ScreenShare) {
          detachTrack(track, remoteScreenRef.current);
          if (remoteScreenTrackRef.current === track) remoteScreenTrackRef.current = null;
          setHasRemoteScreen(false);
        } else if (track.kind === Track.Kind.Video) {
          detachTrack(track, remoteVideoRef.current);
          if (remoteVideoTrackRef.current === track) remoteVideoTrackRef.current = null;
          setHasRemoteVideo(false);
        } else if (track.kind === Track.Kind.Audio) {
          detachTrack(track, remoteAudioRef.current);
          if (remoteAudioTrackRef.current === track) remoteAudioTrackRef.current = null;
        }
      };

      room.on(RoomEvent.ParticipantConnected, () => {
        setHasRemoteParticipant(true);
      });

      room.on(RoomEvent.ParticipantDisconnected, () => {
        const stillConnected = room.remoteParticipants.size > 0;
        setHasRemoteParticipant(stillConnected);
        if (!stillConnected) {
          detachTrack(remoteVideoTrackRef.current, remoteVideoRef.current);
          detachTrack(remoteScreenTrackRef.current, remoteScreenRef.current);
          remoteVideoTrackRef.current = null;
          remoteScreenTrackRef.current = null;
          setHasRemoteVideo(false);
          setHasRemoteScreen(false);
        }
      });

      room.on(RoomEvent.TrackSubscribed, handleRemoteTrackSubscribed);
      room.on(RoomEvent.TrackUnsubscribed, handleRemoteTrackUnsubscribed);

      room.on(RoomEvent.LocalTrackPublished, (publication) => {
        if (publication.source === Track.Source.Camera && publication.videoTrack) {
          localVideoTrackRef.current = publication.videoTrack;
          attachTrack(publication.videoTrack, localVideoRef.current);
        } else if (publication.source === Track.Source.ScreenShare && publication.videoTrack) {
          localScreenTrackRef.current = publication.videoTrack;
          setIsScreenSharing(true);
          attachTrack(publication.videoTrack, localScreenRef.current);
        }
      });

      room.on(RoomEvent.LocalTrackUnpublished, (publication) => {
        if (publication.source === Track.Source.Camera) {
          detachTrack(localVideoTrackRef.current, localVideoRef.current);
          localVideoTrackRef.current = null;
        } else if (publication.source === Track.Source.ScreenShare) {
          detachTrack(localScreenTrackRef.current, localScreenRef.current);
          localScreenTrackRef.current = null;
          setIsScreenSharing(false);
        }
      });

      room.on(RoomEvent.Disconnected, () => {
        detachMedia();
        setHasRemoteVideo(false);
        setHasRemoteScreen(false);
        setHasRemoteParticipant(false);
        setIsScreenSharing(false);
        setElapsedSeconds(0);
        setState('idle');
      });

      await room.connect(data.url, data.token);
      setHasRemoteParticipant(room.remoteParticipants.size > 0);
      room.remoteParticipants.forEach((participant) => {
        participant.trackPublications.forEach((pub) => {
          if (pub.isSubscribed && pub.track) {
            handleRemoteTrackSubscribed(pub.track);
          }
        });
      });

      await room.localParticipant.enableCameraAndMicrophone();

      const camPub = room.localParticipant.getTrackPublication(Track.Source.Camera);
      if (camPub?.videoTrack) {
        localVideoTrackRef.current = camPub.videoTrack;
      }

      setMicEnabled(true);
      setCameraEnabled(true);
      setElapsedSeconds(0);
      setState('connected');
    } catch (err) {
      const msg =
        err?.response?.data?.error?.message ||
        err?.response?.data?.message ||
        err?.message ||
        'Could not start video call.';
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

  const toggleScreenShare = async () => {
    const room = roomRef.current;
    if (!room) return;
    setError('');
    try {
      const next = !isScreenSharing;
      if (next) {
        await room.localParticipant.setScreenShareEnabled(
          true,
          {
            resolution: VideoPresets.h1080.resolution,
            contentHint: 'detail',
            audio: false,
          },
          {
            screenShareEncoding: {
              maxBitrate: 3_000_000,
              maxFramerate: 30,
            },
            videoCodec: 'vp8',
          }
        );
        const pub = room.localParticipant.getTrackPublication(Track.Source.ScreenShare);
        if (pub?.videoTrack) {
          localScreenTrackRef.current = pub.videoTrack;
        }
      } else {
        await room.localParticipant.setScreenShareEnabled(false);
        detachTrack(localScreenTrackRef.current, localScreenRef.current);
        localScreenTrackRef.current = null;
      }
      setIsScreenSharing(next);
    } catch (err) {
      // User cancelling the browser screen picker throws NotAllowedError
      if (err?.name !== 'NotAllowedError') {
        setError(err?.message || 'Could not toggle screen sharing.');
      }
    }
  };

  return (
    <PageShell>
      <div className="page mx-auto max-w-6xl space-y-4">
        {checking ? (
          <div className="rounded-card border border-charcoal/15 bg-card p-6 text-sm text-charcoal/60">
            Checking session and payment status...
          </div>
        ) : !access?.allowed ? (
          <div className="space-y-3 rounded-card border border-line bg-cream p-6 text-sm text-accent">
            <h1 className="text-lg font-semibold">Payment required to join</h1>
            <p>{access?.reason || 'Complete a session payment first to unlock video calling.'}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button variant="outline" to="/search">
                Find a Mentor
              </Button>
              <Button variant="ghost" to="/sessions">
                View My Sessions
              </Button>
            </div>
          </div>
        ) : (
          <div
            ref={containerRef}
            className={
              isFullscreen
                ? 'fixed inset-0 z-50 flex h-screen w-screen flex-col overflow-hidden bg-zinc-950 text-white'
                : 'overflow-hidden rounded-2xl bg-zinc-950 text-white shadow-xl'
            }
          >
            {/* Top meeting bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-3">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-2.5 w-2.5 rounded-full bg-plum" />
                <div>
                  <h1 className="text-sm font-semibold text-white">
                    {access.skillTitle || 'Live Session'}
                  </h1>
                  <p className="text-[11px] text-zinc-400">
                    {state === 'connected'
                      ? `Live · ${formatElapsed(elapsedSeconds)}`
                      : 'Ready to join'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs">
                {activeScreenShare && (
                  <span className="rounded-full bg-plum/20 px-2.5 py-1 font-medium text-cream">
                    {hasRemoteScreen ? 'Participant sharing screen' : 'You are sharing your screen'}
                  </span>
                )}
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-zinc-200 hover:bg-white/10 hover:text-white"
                >
                  <FullscreenIcon active={isFullscreen} />
                  <span>{isFullscreen ? 'Exit full screen' : 'Full screen'}</span>
                </button>
                <Link
                  to={access.sessionId ? `/sessions/${access.sessionId}` : '/sessions'}
                  className="rounded-lg border border-white/15 px-3 py-1.5 text-zinc-300 hover:bg-white/10 hover:text-white"
                >
                  Session details
                </Link>
              </div>
            </div>

            {error && (
              <div className="border-b border-line bg-plum/60 px-5 py-2 text-xs font-medium text-cream">
                {error}
              </div>
            )}

            {/* Video Stage */}
            <div className={isFullscreen ? 'relative flex min-h-0 flex-1 flex-col justify-center p-4' : 'relative p-4'}>
              {state !== 'connected' ? (
                <div className="flex flex-col items-center justify-center gap-4 py-16 text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-plum/15 text-cream">
                    <CameraIcon off={false} />
                  </div>
                  <div className="max-w-md space-y-1">
                    <h2 className="text-xl font-semibold">Ready to join?</h2>
                    <p className="text-sm text-zinc-400">
                      Your payment is verified. Join now to test your camera, microphone, and
                      screen sharing with the other participant.
                    </p>
                  </div>
                  <Button
                    onClick={joinCall}
                    loading={state === 'connecting'}
                    className="bg-plum px-6 py-2.5 text-sm font-semibold text-white hover:bg-plum"
                  >
                    {state === 'connecting' ? 'Joining call...' : 'Join call now'}
                  </Button>
                </div>
              ) : activeScreenShare ? (
                /* Google Meet Presentation Layout */
                <div className="grid gap-3 lg:grid-cols-[1fr_260px]">
                  <div className="relative aspect-video overflow-hidden rounded-xl bg-black ring-1 ring-plum/40">
                    <video
                      ref={remoteScreenRef}
                      autoPlay
                      playsInline
                      className={`h-full w-full object-contain ${hasRemoteScreen ? '' : 'hidden'}`}
                    />
                    <video
                      ref={localScreenRef}
                      autoPlay
                      muted
                      playsInline
                      className={`h-full w-full object-contain ${!hasRemoteScreen && isScreenSharing ? '' : 'hidden'}`}
                    />
                    <span className="absolute left-3 top-3 rounded-md bg-black/70 px-2.5 py-1 text-xs font-medium text-cream backdrop-blur-sm">
                      {hasRemoteScreen ? 'Shared Screen' : 'Your Screen (Sharing)'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
                    <div className="relative aspect-video overflow-hidden rounded-xl bg-zinc-900 ring-1 ring-white/10">
                      <video
                        ref={remoteVideoRef}
                        autoPlay
                        playsInline
                        className={`h-full w-full object-cover ${hasRemoteVideo ? '' : 'hidden'}`}
                      />
                      {!hasRemoteVideo && (
                        <div className="flex h-full items-center justify-center text-xs text-zinc-400">
                          {hasRemoteParticipant ? 'Camera off' : 'Waiting...'}
                        </div>
                      )}
                      <span className="absolute bottom-2 left-2 rounded bg-black/65 px-2 py-0.5 text-[11px]">
                        Other participant
                      </span>
                    </div>

                    <div className="relative aspect-video overflow-hidden rounded-xl bg-zinc-900 ring-1 ring-white/10">
                      <video
                        ref={localVideoRef}
                        autoPlay
                        muted
                        playsInline
                        className={`h-full w-full object-cover ${cameraEnabled ? '' : 'hidden'}`}
                      />
                      {!cameraEnabled && (
                        <div className="flex h-full items-center justify-center text-xs text-zinc-400">
                          Camera off
                        </div>
                      )}
                      <span className="absolute bottom-2 left-2 rounded bg-black/65 px-2 py-0.5 text-[11px]">
                        You {!micEnabled ? '(Muted)' : ''}
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                /* Google Meet Standard Layout with PiP self-view */
                <div className="relative aspect-video max-h-[68vh] w-full overflow-hidden rounded-xl bg-zinc-900 ring-1 ring-white/10">
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    className={`h-full w-full object-cover ${hasRemoteVideo ? '' : 'hidden'}`}
                  />
                  {!hasRemoteVideo && (
                    <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
                      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-zinc-800 text-lg font-semibold text-zinc-300">
                        {hasRemoteParticipant ? 'Cam' : '...'}
                      </div>
                      <p className="text-sm text-zinc-400">
                        {hasRemoteParticipant
                          ? 'Participant has their camera turned off.'
                          : 'Waiting for the other participant to join...'}
                      </p>
                    </div>
                  )}
                  <span className="absolute bottom-3 left-3 rounded-md bg-black/65 px-2.5 py-1 text-xs font-medium backdrop-blur-sm">
                    Other participant
                  </span>

                  {/* Self-view Picture-in-Picture */}
                  <div className="absolute bottom-3 right-3 h-28 w-44 overflow-hidden rounded-xl bg-zinc-800 shadow-lg ring-2 ring-white/20 sm:h-36 sm:w-56">
                    <video
                      ref={localVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className={`h-full w-full object-cover ${cameraEnabled ? '' : 'hidden'}`}
                    />
                    {!cameraEnabled && (
                      <div className="flex h-full items-center justify-center text-xs text-zinc-400">
                        Camera off
                      </div>
                    )}
                    <span className="absolute bottom-1.5 left-2 rounded bg-black/65 px-1.5 py-0.5 text-[10px]">
                      You {!micEnabled ? '(Muted)' : ''}
                    </span>
                  </div>
                </div>
              )}

              <audio ref={remoteAudioRef} autoPlay />
            </div>

            {/* Google Meet Floating Bottom Control Bar */}
            {state === 'connected' && (
              <div className="flex items-center justify-center gap-3 border-t border-white/10 bg-zinc-950/95 px-4 py-4">
                <button
                  type="button"
                  onClick={toggleMic}
                  title={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
                  className={`flex h-12 w-12 items-center justify-center rounded-full transition ${
                    micEnabled
                      ? 'bg-zinc-800 text-white hover:bg-zinc-700'
                      : 'bg-plum text-white hover:bg-plum'
                  }`}
                >
                  <MicIcon muted={!micEnabled} />
                </button>

                <button
                  type="button"
                  onClick={toggleCamera}
                  title={cameraEnabled ? 'Turn off camera' : 'Turn on camera'}
                  className={`flex h-12 w-12 items-center justify-center rounded-full transition ${
                    cameraEnabled
                      ? 'bg-zinc-800 text-white hover:bg-zinc-700'
                      : 'bg-plum text-white hover:bg-plum'
                  }`}
                >
                  <CameraIcon off={!cameraEnabled} />
                </button>

                <button
                  type="button"
                  onClick={toggleScreenShare}
                  title={isScreenSharing ? 'Stop sharing screen' : 'Share your screen'}
                  className={`flex h-12 w-12 items-center justify-center rounded-full transition ${
                    isScreenSharing
                      ? 'bg-plum text-white hover:bg-plum'
                      : 'bg-zinc-800 text-white hover:bg-zinc-700'
                  }`}
                >
                  <ScreenShareIcon />
                </button>

                <button
                  type="button"
                  onClick={toggleFullscreen}
                  title={isFullscreen ? 'Exit full screen' : 'Full screen'}
                  aria-label={isFullscreen ? 'Exit full screen' : 'Full screen'}
                  className={`flex h-12 w-12 items-center justify-center rounded-full transition ${
                    isFullscreen
                      ? 'bg-plum text-white hover:bg-plum'
                      : 'bg-zinc-800 text-white hover:bg-zinc-700'
                  }`}
                >
                  <FullscreenIcon active={isFullscreen} />
                </button>

                <button
                  type="button"
                  onClick={leaveCall}
                  title="Leave call"
                  className="flex h-12 items-center gap-2 rounded-full bg-plum px-5 text-sm font-semibold text-white transition hover:bg-plum"
                >
                  <LeaveIcon />
                  <span className="hidden sm:inline">Leave</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </PageShell>
  );
}
