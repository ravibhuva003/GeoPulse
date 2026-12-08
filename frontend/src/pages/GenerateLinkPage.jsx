import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  PlusCircle,
  Copy,
  Check,
  Share2,
  Clock,
  ShieldAlert,
  Loader2,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import { apiRequest } from '../utils/api';
import { formatDateTime } from '../utils/formatters';

const PRESET_EXPIRATIONS = [
  { label: '15 minutes', minutes: 15 },
  { label: '1 hour', minutes: 60 },
  { label: '6 hours', minutes: 360 },
  { label: '24 hours', minutes: 1440 },
  { label: '7 days', minutes: 10080 },
];

export function GenerateLinkPage() {
  const [description, setDescription] = useState('');
  const [expiresInMinutes, setExpiresInMinutes] = useState(60);
  const [count, setCount] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [generatedLinks, setGeneratedLinks] = useState([]);
  const [copiedId, setCopiedId] = useState(null);

  const handleGenerate = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const qty = Math.min(Math.max(Number(count) || 1, 1), 10);
      const created = [];
      for (let i = 0; i < qty; i += 1) {
        const label = qty > 1 ? `${description.trim()} (#${i + 1})` : description.trim();
        const res = await apiRequest('/api/admin/links', {
          method: 'POST',
          auth: true,
          body: {
            description: label,
            expiresInMinutes: Number(expiresInMinutes),
          },
        });
        created.push(res.link);
      }
      setGeneratedLinks((prev) => [...created, ...prev]);
      setDescription('');
    } catch (err) {
      setError(err.message || 'Failed to generate sharing link.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async (id, url) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError('Could not copy to clipboard. Please copy manually.');
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Generate Location Sharing Link
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Create cryptographically random, expiring links to request voluntary GPS location sharing.
        </p>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
        {error && (
          <div className="mb-4 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300 text-sm flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleGenerate} className="space-y-5">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Link Description / Purpose
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={240}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Roadside assistance pickup or Field technician check-in"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              This description is shown transparently to the recipient before they decide to consent.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Expiration Duration
              </label>
              <div className="flex flex-wrap gap-2 mb-2.5">
                {PRESET_EXPIRATIONS.map((preset) => (
                  <button
                    key={preset.minutes}
                    type="button"
                    onClick={() => setExpiresInMinutes(preset.minutes)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                      Number(expiresInMinutes) === preset.minutes
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="relative">
                <Clock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="number"
                  min={1}
                  max={43200}
                  required
                  value={expiresInMinutes}
                  onChange={(e) => setExpiresInMinutes(e.target.value)}
                  className="w-full pl-10 pr-20 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                  minutes
                </span>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Number of Unique Links
              </label>
              <input
                type="number"
                min={1}
                max={10}
                value={count}
                onChange={(e) => setCount(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                Generate 1 link or up to 10 unique links at once (256-bit random tokens).
              </p>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/60 text-xs text-blue-800 dark:text-blue-300 flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Recipients must click <strong>Share My Current Location</strong> and explicitly grant browser GPS permission. Links automatically expire and terminate active sessions after the set duration.
            </span>
          </div>

          <div className="flex items-center justify-end gap-3">
            <Link
              to="/admin/links"
              className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              Manage All Links
            </Link>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold shadow-sm transition"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlusCircle className="w-4 h-4" />}
              Generate Sharing {Number(count) > 1 ? 'Links' : 'Link'}
            </button>
          </div>
        </form>
      </div>

      {generatedLinks.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Generated Links ({generatedLinks.length})
          </h2>
          {generatedLinks.map((item) => (
            <div
              key={item.id}
              className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-900/60 rounded-2xl p-4 sm:p-5 shadow-sm space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-white">{item.description}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Expires: {formatDateTime(item.expiresAt)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopy(item.id, item.shareUrl)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-medium transition"
                  >
                    {copiedId === item.id ? (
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
                    href={item.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    WhatsApp Share
                  </a>

                  <a
                    href={item.shareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Preview
                  </a>
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs text-slate-700 dark:text-slate-300 break-all">
                {item.shareUrl}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
