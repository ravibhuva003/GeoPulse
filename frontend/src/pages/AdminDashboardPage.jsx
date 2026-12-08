import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Link2,
  Radio,
  Users,
  Activity,
  PlusCircle,
  MapPin,
  RefreshCw,
  AlertCircle,
  Loader2,
} from 'lucide-react';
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

export function AdminDashboardPage() {
  const { socket } = useAdminSocket();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedSessionId, setSelectedSessionId] = useState(null);

  const loadDashboard = useCallback(async () => {
    try {
      setError('');
      const res = await apiRequest('/api/admin/dashboard', { auth: true });
      setData(res);
    } catch (err) {
      setError(err.message || 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (!socket) return;

    const handleLocationUpdate = (updatedSession) => {
      setData((prev) => {
        if (!prev) return prev;
        const activeExists = prev.activeLocations.some(
          (s) => s.sessionId === updatedSession.sessionId
        );
        const nextActive = activeExists
          ? prev.activeLocations.map((s) =>
              s.sessionId === updatedSession.sessionId ? updatedSession : s
            )
          : [updatedSession, ...prev.activeLocations];

        const nextRecent = [
          updatedSession,
          ...prev.recentUpdates.filter((s) => s.sessionId !== updatedSession.sessionId),
        ].slice(0, 15);

        return {
          ...prev,
          stats: {
            ...prev.stats,
            activeSessions: nextActive.length,
            totalUsers: activeExists ? prev.stats.totalUsers : prev.stats.totalUsers + 1,
            totalUpdates: prev.stats.totalUpdates + 1,
          },
          activeLocations: nextActive,
          recentUpdates: nextRecent,
        };
      });
    };

    const handleStopped = ({ sessionId, sharingStatus, stoppedAt }) => {
      setData((prev) => {
        if (!prev) return prev;
        const nextActive = prev.activeLocations.filter((s) => s.sessionId !== sessionId);
        const nextRecent = prev.recentUpdates.map((s) =>
          s.sessionId === sessionId
            ? { ...s, sharingStatus: sharingStatus || 'stopped', stoppedAt }
            : s
        );
        return {
          ...prev,
          stats: {
            ...prev.stats,
            activeSessions: nextActive.length,
          },
          activeLocations: nextActive,
          recentUpdates: nextRecent,
        };
      });
    };

    const handleLinkChange = () => {
      loadDashboard();
    };

    socket.on('location:update', handleLocationUpdate);
    socket.on('location:stopped', handleStopped);
    socket.on('session:expired', handleStopped);
    socket.on('link:created', handleLinkChange);
    socket.on('link:revoked', handleLinkChange);

    return () => {
      socket.off('location:update', handleLocationUpdate);
      socket.off('location:stopped', handleStopped);
      socket.off('session:expired', handleStopped);
      socket.off('link:created', handleLinkChange);
      socket.off('link:revoked', handleLinkChange);
    };
  }, [socket, loadDashboard]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  const stats = data?.stats || {
    totalLinks: 0,
    activeLinks: 0,
    activeSessions: 0,
    totalUsers: 0,
    totalUpdates: 0,
  };
  const activeLocations = data?.activeLocations || [];
  const recentUpdates = data?.recentUpdates || [];

  const statCards = [
    {
      label: 'Total Generated Links',
      value: stats.totalLinks,
      sub: `${stats.activeLinks} currently active`,
      icon: Link2,
      color: 'text-blue-600 bg-blue-50 dark:bg-blue-950/60 dark:text-blue-400',
    },
    {
      label: 'Active Sharing Sessions',
      value: stats.activeSessions,
      sub: 'Live consenting users right now',
      icon: Radio,
      color: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-400',
    },
    {
      label: 'Total Location-Sharing Users',
      value: stats.totalUsers,
      sub: 'Consented sessions recorded',
      icon: Users,
      color: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 dark:text-indigo-400',
    },
    {
      label: 'Recent Location Updates',
      value: stats.totalUpdates,
      sub: `Retention policy: ${data?.retentionHours ?? 72}h`,
      icon: Activity,
      color: 'text-amber-600 bg-amber-50 dark:bg-amber-950/60 dark:text-amber-400',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Admin Dashboard</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Real-time overview of sharing links and consenting user locations.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadDashboard}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
          <Link
            to="/admin/generate"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-sm transition"
          >
            <PlusCircle className="w-4 h-4" />
            Generate Link
          </Link>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {/* Stat cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {statCards.map(({ label, value, sub, icon: Icon, color }) => (
          <div
            key={label}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {label}
                </p>
                <p className="text-3xl font-bold text-slate-900 dark:text-white mt-2">{value}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{sub}</p>
              </div>
              <div className={`p-2.5 rounded-xl ${color}`}>
                <Icon className="w-5 h-5" />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Interactive Map + Active Sessions */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Live Consenting Users Map
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Click any marker to inspect coordinates, accuracy radius, and timestamp.
              </p>
            </div>
            <Link
              to="/admin/map"
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
            >
              Open Full Map
            </Link>
          </div>

          <LeafletMap
            sessions={activeLocations}
            selectedSessionId={selectedSessionId}
            onSelectSession={setSelectedSessionId}
            heightClass="h-[380px]"
          />
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Active Sessions ({activeLocations.length})
            </h2>
            <StatusBadge status={activeLocations.length > 0 ? 'active' : 'stopped'} />
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto max-h-[380px] pr-1">
            {activeLocations.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                No active sharing sessions right now. Generate and share a link to receive consented locations.
              </div>
            ) : (
              activeLocations.map((session) => (
                <button
                  key={session.sessionId}
                  type="button"
                  onClick={() => setSelectedSessionId(session.sessionId)}
                  className={`w-full text-left p-3.5 rounded-xl border transition ${
                    selectedSessionId === session.sessionId
                      ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-900 dark:text-white truncate">
                      {session.displayName || session.sessionId}
                    </span>
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium shrink-0">
                      {formatRelativeTime(session.lastUpdatedAt)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {session.link?.description || 'Shared link'}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-xs font-mono text-slate-600 dark:text-slate-300">
                    <span>
                      {formatCoord(session.latitude)}, {formatCoord(session.longitude)}
                    </span>
                    <span>{formatAccuracy(session.accuracy)}</span>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Recent Location Updates Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Recent Location Sessions & Updates
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Only explicit recipient-consented coordinates appear here.
            </p>
          </div>
          <Link
            to="/admin/history"
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            View All History
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-xs uppercase text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">User / Session ID</th>
                <th className="px-5 py-3 font-medium">Link Purpose</th>
                <th className="px-5 py-3 font-medium">Coordinates</th>
                <th className="px-5 py-3 font-medium">Accuracy</th>
                <th className="px-5 py-3 font-medium">Last Updated</th>
                <th className="px-5 py-3 font-medium">Status</th>
                <th className="px-5 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {recentUpdates.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-slate-500 dark:text-slate-400">
                    No location sessions recorded yet.
                  </td>
                </tr>
              ) : (
                recentUpdates.map((item) => (
                  <tr
                    key={item.sessionId}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition"
                  >
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {item.displayName || 'Consenting User'}
                      </div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                        {item.sessionId}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-slate-700 dark:text-slate-300 max-w-[220px] truncate">
                      {item.link?.description || '—'}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-700 dark:text-slate-300">
                      {formatCoord(item.latitude)}, {formatCoord(item.longitude)}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600 dark:text-slate-300">
                      {formatAccuracy(item.accuracy)}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600 dark:text-slate-400">
                      <div>{formatRelativeTime(item.lastUpdatedAt)}</div>
                      <div className="text-[11px] opacity-80">{formatDateTime(item.lastUpdatedAt)}</div>
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={item.sharingStatus} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {item.sharingStatus === 'active' ? (
                        <button
                          type="button"
                          onClick={() => setSelectedSessionId(item.sessionId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          Locate
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
