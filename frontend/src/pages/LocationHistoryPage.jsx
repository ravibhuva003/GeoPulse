import { useCallback, useEffect, useState } from 'react';
import { Trash2, RefreshCw, ShieldCheck, Loader2, AlertCircle } from 'lucide-react';
import { apiRequest } from '../utils/api';
import { StatusBadge } from '../components/StatusBadge';
import { formatAccuracy, formatCoord, formatDateTime } from '../utils/formatters';

export function LocationHistoryPage() {
  const [sessions, setSessions] = useState([]);
  const [updates, setUpdates] = useState([]);
  const [retentionHours, setRetentionHours] = useState(72);
  const [statusFilter, setStatusFilter] = useState('all');
  const [viewTab, setViewTab] = useState('sessions');
  const [loading, setLoading] = useState(true);
  const [cleaning, setCleaning] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const loadHistory = useCallback(async () => {
    try {
      setError('');
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      const res = await apiRequest(`/api/admin/locations/history?${params.toString()}`, {
        auth: true,
      });
      setSessions(res.sessions || []);
      setUpdates(res.updates || []);
      setRetentionHours(res.retentionHours || 72);
    } catch (err) {
      setError(err.message || 'Failed to load location history.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleCleanup = async (purgeAllStopped = false) => {
    if (
      purgeAllStopped &&
      !window.confirm('Delete all stopped and expired location records immediately?')
    ) {
      return;
    }
    setCleaning(true);
    setNotice('');
    try {
      const res = await apiRequest('/api/admin/retention/cleanup', {
        method: 'POST',
        auth: true,
        body: { purgeAllStopped },
      });
      setNotice(
        `Cleanup complete: removed ${res.deletedSessions} sessions and ${res.deletedUpdates} coordinate pings.`
      );
      await loadHistory();
    } catch (err) {
      setError(err.message || 'Retention cleanup failed.');
    } finally {
      setCleaning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Location History</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Audit consenting sessions, GPS coordinate updates, and data retention cleanup.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadHistory}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            disabled={cleaning}
            onClick={() => handleCleanup(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 text-xs font-medium transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Purge Stopped/Expired
          </button>
        </div>
      </div>

      {/* Retention Policy Banner */}
      <div className="p-4 rounded-2xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs sm:text-sm text-blue-900 dark:text-blue-200">
          <ShieldCheck className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
          <div>
            <strong>Automated Retention Policy:</strong> Stopped and expired location records are automatically deleted after{' '}
            <strong>{retentionHours} hours</strong>. No IP addresses or unnecessary personal identifiers are stored.
          </div>
        </div>
        <button
          type="button"
          disabled={cleaning}
          onClick={() => handleCleanup(false)}
          className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium shrink-0 transition"
        >
          Run Retention Policy Now
        </button>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 text-sm">
          {notice}
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setViewTab('sessions')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition ${
              viewTab === 'sessions'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Sharing Sessions ({sessions.length})
          </button>
          <button
            type="button"
            onClick={() => setViewTab('updates')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition ${
              viewTab === 'updates'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Coordinate Updates ({updates.length})
          </button>
        </div>

        {viewTab === 'sessions' && (
          <div className="flex gap-1.5">
            {['all', 'active', 'stopped', 'expired'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium capitalize transition ${
                  statusFilter === st
                    ? 'bg-blue-600 text-white'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        </div>
      ) : viewTab === 'sessions' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-medium">User / Session ID</th>
                  <th className="px-5 py-3 font-medium">Sharing Link</th>
                  <th className="px-5 py-3 font-medium">Latest Coordinates</th>
                  <th className="px-5 py-3 font-medium">Accuracy</th>
                  <th className="px-5 py-3 font-medium">Consent Time</th>
                  <th className="px-5 py-3 font-medium">Last Updated</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {sessions.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-slate-500 dark:text-slate-400">
                      No sessions match the selected filter.
                    </td>
                  </tr>
                ) : (
                  sessions.map((s) => (
                    <tr key={s.sessionId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {s.displayName || 'Consenting User'}
                        </div>
                        <div className="text-xs font-mono text-slate-500">{s.sessionId}</div>
                      </td>
                      <td className="px-5 py-3.5 text-slate-700 dark:text-slate-300 max-w-[200px] truncate">
                        {s.link?.description || '—'}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs">
                        {formatCoord(s.latitude)}, {formatCoord(s.longitude)}
                      </td>
                      <td className="px-5 py-3.5">{formatAccuracy(s.accuracy)}</td>
                      <td className="px-5 py-3.5 text-xs text-slate-500 dark:text-slate-400">
                        {formatDateTime(s.consentAt)}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-500 dark:text-slate-400">
                        {formatDateTime(s.lastUpdatedAt)}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge status={s.sharingStatus} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-medium">Session ID</th>
                  <th className="px-5 py-3 font-medium">Sharing Link</th>
                  <th className="px-5 py-3 font-medium">Latitude</th>
                  <th className="px-5 py-3 font-medium">Longitude</th>
                  <th className="px-5 py-3 font-medium">Accuracy</th>
                  <th className="px-5 py-3 font-medium">Recorded At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {updates.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-slate-500 dark:text-slate-400">
                      No coordinate updates recorded yet.
                    </td>
                  </tr>
                ) : (
                  updates.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-3 font-mono text-xs">{u.sessionId}</td>
                      <td className="px-5 py-3 text-slate-700 dark:text-slate-300 max-w-[200px] truncate">
                        {u.linkDescription || '—'}
                      </td>
                      <td className="px-5 py-3 font-mono text-xs">{formatCoord(u.latitude)}</td>
                      <td className="px-5 py-3 font-mono text-xs">{formatCoord(u.longitude)}</td>
                      <td className="px-5 py-3">{formatAccuracy(u.accuracy)}</td>
                      <td className="px-5 py-3 text-xs text-slate-500 dark:text-slate-400">
                        {formatDateTime(u.recordedAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
