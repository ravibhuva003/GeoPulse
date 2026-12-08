import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Copy,
  Check,
  Share2,
  Ban,
  History,
  Trash2,
  Search,
  PlusCircle,
  Loader2,
  AlertCircle,
  X,
} from 'lucide-react';
import { apiRequest } from '../utils/api';
import { StatusBadge } from '../components/StatusBadge';
import {
  formatAccuracy,
  formatCoord,
  formatDateTime,
  formatTimeRemaining,
} from '../utils/formatters';

export function ManageLinksPage() {
  const [links, setLinks] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [historyModal, setHistoryModal] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);

  const loadLinks = useCallback(async () => {
    try {
      setError('');
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());
      const res = await apiRequest(`/api/admin/links?${params.toString()}`, { auth: true });
      setLinks(res.links || []);
    } catch (err) {
      setError(err.message || 'Failed to load links.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadLinks();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadLinks]);

  const handleCopy = async (id, shareUrl) => {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleRevoke = async (link) => {
    if (!window.confirm(`Revoke link "${link.description}"? Active sharing sessions for this link will stop immediately.`)) {
      return;
    }
    setBusyId(link.id);
    try {
      await apiRequest(`/api/admin/links/${link.id}/revoke`, { method: 'POST', auth: true });
      await loadLinks();
    } catch (err) {
      setError(err.message || 'Failed to revoke link.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (link) => {
    if (!window.confirm(`Permanently delete "${link.description}" and its location history?`)) {
      return;
    }
    setBusyId(link.id);
    try {
      await apiRequest(`/api/admin/links/${link.id}`, { method: 'DELETE', auth: true });
      setLinks((prev) => prev.filter((item) => item.id !== link.id));
    } catch (err) {
      setError(err.message || 'Failed to delete link.');
    } finally {
      setBusyId(null);
    }
  };

  const openHistory = async (link) => {
    setHistoryLoading(true);
    setHistoryModal({ link, sessions: [], updates: [] });
    try {
      const res = await apiRequest(`/api/admin/links/${link.id}/history`, { auth: true });
      setHistoryModal(res);
    } catch (err) {
      setError(err.message || 'Failed to fetch link usage history.');
      setHistoryModal(null);
    } finally {
      setHistoryLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Manage Sharing Links</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Copy URLs, share via WhatsApp, inspect usage history, or revoke active links.
          </p>
        </div>
        <Link
          to="/admin/generate"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium shadow-sm transition self-start"
        >
          <PlusCircle className="w-4 h-4" />
          New Link
        </Link>
      </div>

      {/* Filters */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-3 justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by link description..."
            className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {['all', 'active', 'expired', 'revoked'].map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium capitalize transition ${
                statusFilter === status
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="w-7 h-7 animate-spin text-blue-600" />
        </div>
      ) : links.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-12 text-center space-y-3">
          <p className="text-slate-600 dark:text-slate-300 font-medium">No sharing links found</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Create a new sharing link to request a user's location with explicit consent.
          </p>
          <Link
            to="/admin/generate"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-sm font-medium"
          >
            <PlusCircle className="w-4 h-4" />
            Generate First Link
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {links.map((link) => (
            <div
              key={link.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="font-semibold text-slate-900 dark:text-white truncate">
                    {link.description}
                  </h3>
                  <StatusBadge status={link.status} />
                  {link.status === 'active' && (
                    <span className="text-xs font-medium text-blue-600 dark:text-blue-400">
                      {formatTimeRemaining(link.expiresAt)}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                  <span>Created: {formatDateTime(link.createdAt)}</span>
                  <span>Expires: {formatDateTime(link.expiresAt)}</span>
                  <span>
                    Sessions: <strong>{link.sessionCount}</strong> ({link.activeSessionCount} active)
                  </span>
                </div>

                {link.shareUrl && link.status === 'active' && (
                  <div className="pt-1 font-mono text-xs text-slate-600 dark:text-slate-400 truncate max-w-2xl">
                    {link.shareUrl}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {link.status === 'active' && link.shareUrl && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleCopy(link.id, link.shareUrl)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium transition"
                    >
                      {copiedId === link.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy Link
                        </>
                      )}
                    </button>

                    <a
                      href={link.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => openHistory(link)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition"
                >
                  <History className="w-3.5 h-3.5" />
                  Usage History
                </button>

                {link.status === 'active' ? (
                  <button
                    type="button"
                    disabled={busyId === link.id}
                    onClick={() => handleRevoke(link)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-xs font-medium transition"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    Revoke
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === link.id}
                    onClick={() => handleDelete(link)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-medium transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Link Usage History Modal */}
      {historyModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-white">
                  Usage History — {historyModal.link.description}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Consenting sessions & coordinates recorded for this link
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryModal(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {historyLoading ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                </div>
              ) : historyModal.sessions.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-8">
                  No one has consented to share location on this link yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {historyModal.sessions.map((session) => (
                    <div
                      key={session.sessionId}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {session.displayName || 'Consenting User'} ({session.sessionId})
                        </span>
                        <StatusBadge status={session.sharingStatus} />
                      </div>
                      <div className="font-mono text-slate-700 dark:text-slate-300">
                        Lat: {formatCoord(session.latitude)} | Lng: {formatCoord(session.longitude)} | Accuracy:{' '}
                        {formatAccuracy(session.accuracy)}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-4">
                        <span>Consented: {formatDateTime(session.consentAt)}</span>
                        <span>Last update: {formatDateTime(session.lastUpdatedAt)}</span>
                        <span>Updates: {session.updateCount || 1}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
