import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, MapPin, Loader2, AlertCircle } from 'lucide-react';
import { apiRequest } from '../utils/api';
import { useAdminSocket } from '../context/AdminSocketContext';
import { LeafletMap } from '../components/LeafletMap';
import { StatusBadge } from '../components/StatusBadge';
import {
  formatAccuracy,
  formatCoord,
  formatDateTime,
  formatRelativeTime,
} from '../utils/formatters';

export function LiveMapPage() {
  const { socket } = useAdminSocket();
  const [sessions, setSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadActive = useCallback(async () => {
    try {
      setError('');
      const res = await apiRequest('/api/admin/locations/active', { auth: true });
      setSessions(res.sessions || []);
    } catch (err) {
      setError(err.message || 'Failed to load active locations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadActive();
  }, [loadActive]);

  useEffect(() => {
    if (!socket) return;

    const handleUpdate = (updated) => {
      setSessions((prev) => {
        const exists = prev.some((s) => s.sessionId === updated.sessionId);
        return exists
          ? prev.map((s) => (s.sessionId === updated.sessionId ? updated : s))
          : [updated, ...prev];
      });
    };

    const handleStop = ({ sessionId }) => {
      setSessions((prev) => prev.filter((s) => s.sessionId !== sessionId));
    };

    socket.on('location:update', handleUpdate);
    socket.on('location:stopped', handleStop);
    socket.on('session:expired', handleStop);

    return () => {
      socket.off('location:update', handleUpdate);
      socket.off('location:stopped', handleStop);
      socket.off('session:expired', handleStop);
    };
  }, [socket]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Live Location Map</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Interactive OpenStreetMap view of all active consenting sessions with accuracy circles.
          </p>
        </div>
        <button
          type="button"
          onClick={loadActive}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition self-start"
        >
          <RefreshCw className="w-4 h-4" />
          Sync Now
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-24">
          <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
          <div className="lg:col-span-3">
            <LeafletMap
              sessions={sessions}
              selectedSessionId={selectedSessionId}
              onSelectSession={setSelectedSessionId}
              heightClass="h-[540px]"
            />
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col max-h-[540px]">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-semibold text-sm text-slate-900 dark:text-white">
                Active Users ({sessions.length})
              </h2>
              <StatusBadge status={sessions.length > 0 ? 'active' : 'stopped'} />
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {sessions.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  Waiting for recipients to open a link and grant GPS consent.
                </div>
              ) : (
                sessions.map((session) => (
                  <button
                    key={session.sessionId}
                    type="button"
                    onClick={() => setSelectedSessionId(session.sessionId)}
                    className={`w-full text-left p-3 rounded-xl border transition ${
                      selectedSessionId === session.sessionId
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-xs text-slate-900 dark:text-white truncate flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                        {session.displayName || session.sessionId}
                      </span>
                      <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        {formatRelativeTime(session.lastUpdatedAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-1">
                      {session.link?.description}
                    </p>
                    <div className="mt-1.5 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                      {formatCoord(session.latitude)}, {formatCoord(session.longitude)}
                    </div>
                    <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 flex justify-between">
                      <span>{formatAccuracy(session.accuracy)}</span>
                      <span>{formatDateTime(session.lastUpdatedAt)}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
