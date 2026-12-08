import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import {
  MapPin,
  Radio,
  Square,
  AlertTriangle,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { apiRequest, SOCKET_BASE_URL } from '../utils/api';
import { useTheme } from '../context/ThemeContext';
import { formatAccuracy, formatCoord, formatTimeRemaining } from '../utils/formatters';

export function PublicSharePage() {
  const { token } = useParams();
  useTheme();

  const [linkState, setLinkState] = useState('loading'); // loading | active | invalid | expired | revoked
  const [linkInfo, setLinkInfo] = useState(null);
  const [linkError, setLinkError] = useState('');

  const [sharingPhase, setSharingPhase] = useState('idle'); // idle | requesting | active | stopped | denied | error
  const [statusMessage, setStatusMessage] = useState('');
  const [sessionData, setSessionData] = useState(null);
  const [stopping, setStopping] = useState(false);

  const watchIdRef = useRef(null);
  const socketRef = useRef(null);
  const sessionIdRef = useRef(null);
  const expiryTimerRef = useRef(null);

  const stopLocalWatchers = () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (expiryTimerRef.current) {
      clearTimeout(expiryTimerRef.current);
      expiryTimerRef.current = null;
    }
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
  };

  useEffect(() => {
    let cancelled = false;
    async function validateLink() {
      setLinkState('loading');
      try {
        const res = await apiRequest(`/api/public/share/${encodeURIComponent(token)}`);
        if (cancelled) return;
        setLinkInfo(res.link);
        setLinkState('active');
      } catch (err) {
        if (cancelled) return;
        const status = err.data?.status;
        if (status === 'revoked') {
          setLinkState('revoked');
        } else if (status === 'expired') {
          setLinkState('expired');
        } else {
          setLinkState('invalid');
        }
        setLinkInfo(err.data?.description ? { description: err.data.description } : null);
        setLinkError(err.message || 'This location sharing link is unavailable.');
      }
    }

    validateLink();

    return () => {
      cancelled = true;
      stopLocalWatchers();
    };
  }, [token]);

  const startLiveSocketAndWatch = (sessionId, expiresAt) => {
    stopLocalWatchers();

    if (expiresAt) {
      const msUntilExpiry = new Date(expiresAt).getTime() - Date.now();
      if (msUntilExpiry > 0) {
        expiryTimerRef.current = setTimeout(() => {
          stopLocalWatchers();
          setSharingPhase('stopped');
          setLinkState('expired');
          setStatusMessage('This sharing link has expired. Location updates have stopped.');
        }, msUntilExpiry);
      }
    }

    const socket = io(SOCKET_BASE_URL, {
      auth: {
        role: 'recipient',
        shareToken: token,
        sessionId,
      },
      transports: ['websocket', 'polling'],
    });

    socket.on('session:terminated', ({ reason, message }) => {
      stopLocalWatchers();
      setSharingPhase('stopped');
      if (reason === 'revoked') setLinkState('revoked');
      if (reason === 'expired') setLinkState('expired');
      setStatusMessage(message || 'Location sharing was stopped.');
    });

    socketRef.current = socket;

    if (navigator.geolocation) {
      watchIdRef.current = navigator.geolocation.watchPosition(
        async (pos) => {
          if (sessionIdRef.current !== sessionId) return;
          const coords = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          };

          if (socketRef.current?.connected) {
            socketRef.current.emit('recipient:location', coords, (ack) => {
              if (ack?.ok) {
                setSessionData((prev) => ({
                  ...prev,
                  ...coords,
                  lastUpdatedAt: ack.lastUpdatedAt,
                  updateCount: ack.updateCount,
                }));
              }
            });
          } else {
            try {
              const res = await apiRequest(`/api/public/share/${encodeURIComponent(token)}/location`, {
                method: 'POST',
                body: {
                  consentGiven: true,
                  sessionId,
                  ...coords,
                },
              });
              setSessionData((prev) => ({ ...prev, ...res }));
            } catch {
              // Ignore transient network errors during watch; termination is handled separately.
            }
          }
        },
        (geoErr) => {
          if (geoErr.code === 1) {
            stopLocalWatchers();
            setSharingPhase('denied');
            setStatusMessage('Location permission was revoked in your browser. Sharing has stopped.');
          }
        },
        {
          enableHighAccuracy: true,
          maximumAge: 5000,
          timeout: 15000,
        }
      );
    }
  };

  const handleAllowLocation = () => {
    if (!navigator.geolocation) {
      setSharingPhase('error');
      setStatusMessage('Your browser does not support the Geolocation API.');
      return;
    }

    setSharingPhase('requesting');
    setStatusMessage('');

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const payload = {
            consentGiven: true,
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy,
          };

          const res = await apiRequest(
            `/api/public/share/${encodeURIComponent(token)}/location`,
            {
              method: 'POST',
              body: payload,
            }
          );

          sessionIdRef.current = res.sessionId;
          setSessionData(res);
          setSharingPhase('active');
          setStatusMessage('Live location sharing is active.');

          startLiveSocketAndWatch(res.sessionId, res.expiresAt);
        } catch (err) {
          setSharingPhase('error');
          setStatusMessage(err.message || 'Could not send location to server.');
        }
      },
      (geoError) => {
        stopLocalWatchers();
        if (geoError.code === geoError.PERMISSION_DENIED) {
          setSharingPhase('denied');
          setStatusMessage(
            'Location permission was denied. Your location was not collected.'
          );
        } else if (geoError.code === geoError.POSITION_UNAVAILABLE) {
          setSharingPhase('error');
          setStatusMessage('Location information is currently unavailable from your device.');
        } else if (geoError.code === geoError.TIMEOUT) {
          setSharingPhase('error');
          setStatusMessage('Location request timed out. Please try again.');
        } else {
          setSharingPhase('error');
          setStatusMessage('Unable to retrieve your location.');
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      }
    );
  };

  const handleDenyLocation = () => {
    stopLocalWatchers();
    setSharingPhase('denied');
    setStatusMessage('Location permission was denied. Your location was not collected.');
  };

  const handleStopSharing = async () => {
    setStopping(true);
    const activeSessionId = sessionIdRef.current;
    stopLocalWatchers();
    sessionIdRef.current = null;

    try {
      if (activeSessionId) {
        await apiRequest(`/api/public/share/${encodeURIComponent(token)}/stop`, {
          method: 'POST',
          body: { sessionId: activeSessionId },
        });
      }
    } catch {
      // Even if network fails, local geolocation watcher is already cleared.
    } finally {
      setStopping(false);
      setSharingPhase('stopped');
      setStatusMessage('Location sharing stopped. No further updates will be sent.');
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 px-4 py-6 flex flex-col items-center justify-center">
      <div className="w-full max-w-[340px] space-y-3">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-lg overflow-hidden">
          {linkState === 'loading' ? (
            <div className="px-6 py-10 flex flex-col items-center gap-3 text-slate-500 dark:text-slate-400">
              <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
              <p className="text-sm">Verifying link...</p>
            </div>
          ) : linkState !== 'active' ? (
            <div className="px-6 py-7 text-center space-y-3">
              <div className="w-10 h-10 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h1 className="text-base font-semibold text-slate-900 dark:text-white">
                {linkState === 'revoked'
                  ? 'Link Revoked'
                  : linkState === 'expired'
                  ? 'Link Expired'
                  : 'Invalid Sharing Link'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">{linkError}</p>
            </div>
          ) : sharingPhase === 'idle' ? (
            <>
              <div className="px-6 pt-6 pb-5 text-center space-y-2.5">
                <div className="flex justify-center">
                  <MapPin className="w-6 h-6 text-blue-600 dark:text-blue-400" />
                </div>
                <h1 className="text-[17px] leading-snug font-medium text-slate-900 dark:text-white">
                  Allow <strong className="font-semibold">GeoPulse</strong> to access your current location?
                </h1>
                {linkInfo?.description && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {linkInfo.description} ({formatTimeRemaining(linkInfo.expiresAt)})
                  </p>
                )}
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleAllowLocation}
                  className="w-full py-3.5 text-[15px] font-medium text-blue-600 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800/60 active:bg-slate-100 transition"
                >
                  Allow
                </button>
                <button
                  type="button"
                  onClick={handleDenyLocation}
                  className="w-full py-3.5 text-[15px] font-medium text-blue-600 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800/60 active:bg-slate-100 transition"
                >
                  Deny
                </button>
              </div>
            </>
          ) : sharingPhase === 'requesting' ? (
            <div className="px-6 py-8 text-center space-y-3">
              <Loader2 className="w-6 h-6 animate-spin text-blue-600 mx-auto" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Waiting for browser location permission...
              </p>
            </div>
          ) : sharingPhase === 'active' && sessionData ? (
            <>
              <div className="px-6 pt-6 pb-5 text-center space-y-3">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-medium">
                  <Radio className="w-3.5 h-3.5 animate-pulse" />
                  Location Sharing Active
                </div>
                <p className="text-xs font-mono text-slate-600 dark:text-slate-300">
                  {formatCoord(sessionData.latitude)}, {formatCoord(sessionData.longitude)} ({formatAccuracy(sessionData.accuracy)})
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {statusMessage}
                </p>
              </div>

              <div className="border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={stopping}
                  onClick={handleStopSharing}
                  className="w-full py-3.5 text-[15px] font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition flex items-center justify-center gap-2"
                >
                  {stopping ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Square className="w-3.5 h-3.5 fill-current" />
                  )}
                  Stop Sharing
                </button>
              </div>
            </>
          ) : sharingPhase === 'stopped' ? (
            <div className="px-6 py-7 text-center space-y-2.5">
              <CheckCircle2 className="w-7 h-7 text-slate-500 mx-auto" />
              <h1 className="text-base font-medium text-slate-900 dark:text-white">
                Sharing Stopped
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">{statusMessage}</p>
            </div>
          ) : (
            <>
              <div className="px-6 pt-6 pb-5 text-center space-y-2">
                <MapPin className="w-6 h-6 text-slate-400 mx-auto" />
                <h1 className="text-base font-medium text-slate-900 dark:text-white">
                  {sharingPhase === 'denied' ? 'Permission Denied' : 'Location Unavailable'}
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400">{statusMessage}</p>
              </div>
              <div className="border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={handleAllowLocation}
                  className="w-full py-3.5 text-[15px] font-medium text-blue-600 dark:text-blue-400 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition"
                >
                  Allow
                </button>
              </div>
            </>
          )}
        </div>

        <div className="text-center">
          <Link
            to="/privacy"
            className="text-[11px] text-slate-500 dark:text-slate-400 hover:underline"
          >
            Privacy Policy
          </Link>
        </div>
      </div>
    </div>
  );
}
