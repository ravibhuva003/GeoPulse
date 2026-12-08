import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import {
  MapPin,
  ShieldCheck,
  Radio,
  Square,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Clock,
  Lock,
  Sun,
  Moon,
} from 'lucide-react';
import { apiRequest, SOCKET_BASE_URL } from '../utils/api';
import { Logo } from '../components/Logo';
import { useTheme } from '../context/ThemeContext';
import { formatAccuracy, formatCoord, formatDateTime, formatTimeRemaining } from '../utils/formatters';

export function PublicSharePage() {
  const { token } = useParams();
  const { theme, toggleTheme } = useTheme();

  const [linkState, setLinkState] = useState('loading'); // loading | active | invalid | expired | revoked
  const [linkInfo, setLinkInfo] = useState(null);
  const [linkError, setLinkError] = useState('');

  const [displayName, setDisplayName] = useState('');
  const [liveUpdates, setLiveUpdates] = useState(true);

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

    if (!liveUpdates) return;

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

  const handleShareLocation = () => {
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
            displayName: displayName.trim() || undefined,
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
          setStatusMessage(
            liveUpdates
              ? 'Location sharing is active with live updates.'
              : 'Your current location was shared once.'
          );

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
            'Location permission was denied. We have not collected your location and will not attempt any alternative tracking method.'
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
      setStatusMessage('Location sharing has been stopped. No further updates will be sent.');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-slate-100 dark:from-slate-950 dark:to-slate-900 px-4 py-6 sm:py-10 flex flex-col items-center justify-center">
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-between">
          <Logo size="md" showTagline />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 shadow-sm"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-xl shadow-slate-900/5 p-6 sm:p-7 space-y-5">
          {linkState === 'loading' ? (
            <div className="py-12 flex flex-col items-center gap-3 text-slate-500 dark:text-slate-400">
              <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
              <p className="text-sm">Verifying sharing link...</p>
            </div>
          ) : linkState !== 'active' ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                  {linkState === 'revoked'
                    ? 'Link Revoked'
                    : linkState === 'expired'
                    ? 'Link Expired'
                    : 'Invalid Sharing Link'}
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400">{linkError}</p>
              </div>
              <Link
                to="/privacy"
                className="inline-block text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                Read Privacy Policy
              </Link>
            </div>
          ) : (
            <>
              <div className="space-y-2 text-center">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mx-auto">
                  <MapPin className="w-6 h-6" />
                </div>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
                  Share Your Location
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  An administrator has requested your current GPS location for the purpose below.
                </p>
              </div>

              {/* Request purpose card */}
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Requested Purpose
                </div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">
                  {linkInfo?.description}
                </p>
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 pt-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span>
                    Expires {formatDateTime(linkInfo?.expiresAt)} ({formatTimeRemaining(linkInfo?.expiresAt)})
                  </span>
                </div>
              </div>

              {/* Idle / Denied / Error / Stopped pre-consent controls */}
              {sharingPhase !== 'active' && (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Display Label (optional)
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="e.g., Alex (optional)"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 transition">
                    <input
                      type="checkbox"
                      checked={liveUpdates}
                      onChange={(e) => setLiveUpdates(e.target.checked)}
                      className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      <strong className="text-slate-900 dark:text-white block">
                        Enable live location updates
                      </strong>
                      Keep updating coordinates automatically while this page remains open until you click Stop Sharing.
                    </span>
                  </label>

                  {sharingPhase === 'denied' && (
                    <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                      <strong>Permission Denied:</strong> {statusMessage}
                    </div>
                  )}

                  {sharingPhase === 'error' && (
                    <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-800 dark:text-amber-300">
                      {statusMessage}
                    </div>
                  )}

                  {sharingPhase === 'stopped' && (
                    <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-300 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-slate-500 shrink-0" />
                      <span>{statusMessage}</span>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      disabled={sharingPhase === 'requesting'}
                      onClick={handleShareLocation}
                      className="w-full py-3.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-sm shadow-lg shadow-blue-600/20 transition flex items-center justify-center gap-2"
                    >
                      {sharingPhase === 'requesting' ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Requesting Browser Permission...
                        </>
                      ) : (
                        <>
                          <MapPin className="w-4 h-4" />
                          Share My Current Location
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled
                      className="w-full py-2.5 px-4 rounded-2xl border border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-600 text-xs font-medium cursor-not-allowed flex items-center justify-center gap-1.5"
                    >
                      <Square className="w-3.5 h-3.5" />
                      Stop Sharing (Not Active)
                    </button>
                  </div>
                </div>
              )}

              {/* Active Sharing View */}
              {sharingPhase === 'active' && sessionData && (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 space-y-2">
                    <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-semibold text-sm">
                      <Radio className="w-4 h-4 animate-pulse" />
                      <span>Location Sharing Active</span>
                    </div>
                    <p className="text-xs text-emerald-700/90 dark:text-emerald-300/90">
                      {statusMessage}
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-2">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Coordinates</span>
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">
                        {formatCoord(sessionData.latitude)}, {formatCoord(sessionData.longitude)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Accuracy</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {formatAccuracy(sessionData.accuracy)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Last Updated</span>
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {formatDateTime(sessionData.lastUpdatedAt)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Session ID</span>
                      <span className="font-mono text-slate-600 dark:text-slate-400">
                        {sessionData.sessionId}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={stopping}
                    onClick={handleStopSharing}
                    className="w-full py-3.5 px-4 rounded-2xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white font-semibold text-sm shadow-lg shadow-rose-600/20 transition flex items-center justify-center gap-2"
                  >
                    {stopping ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Square className="w-4 h-4 fill-current" />
                    )}
                    Stop Sharing
                  </button>
                </div>
              )}

              {/* Privacy notice */}
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <span>
                    <strong>Your privacy matters:</strong> Your browser asks for explicit permission first. We do not collect your IP address, device fingerprint, or background location after you tap Stop Sharing.
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="inline-flex items-center gap-1">
                    <Lock className="w-3.5 h-3.5" />
                    Encrypted HTTPS transport
                  </span>
                  <Link
                    to="/privacy"
                    className="text-blue-600 dark:text-blue-400 font-medium hover:underline"
                  >
                    Privacy Policy
                  </Link>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
