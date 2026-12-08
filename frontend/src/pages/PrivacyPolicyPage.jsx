import { Link } from 'react-router-dom';
import { ShieldCheck, Lock, EyeOff, Clock, ArrowLeft, Sun, Moon } from 'lucide-react';
import { Logo } from '../components/Logo';
import { useTheme } from '../context/ThemeContext';

export function PrivacyPolicyPage() {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-8 px-4">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Logo showTagline />
          <div className="flex items-center gap-2">
            <Link
              to="/admin/login"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Admin Portal
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
          <div className="space-y-2 border-b border-slate-200 dark:border-slate-800 pb-5">
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
              Privacy Policy & Consent Commitment
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              How GeoPulse handles location permissions, coordinate data, and retention.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-sm text-blue-600 dark:text-blue-400">
                <ShieldCheck className="w-4 h-4" />
                Explicit Opt-In Consent
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Location is never requested automatically on page load. Coordinates are accessed only after you click "Share My Current Location" and accept your browser's permission prompt.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-sm text-emerald-600 dark:text-emerald-400">
                <EyeOff className="w-4 h-4" />
                Zero Covert Collection
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                If you deny browser location permission, we do not attempt IP-based geolocation, Wi-Fi triangulation, or any background workaround.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-sm text-indigo-600 dark:text-indigo-400">
                <Lock className="w-4 h-4" />
                Minimal Data Stored
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                We store only your session ID, optional label (if entered), latitude, longitude, accuracy in meters, consent timestamp, and sharing status. No IP addresses or device identifiers are stored.
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center gap-2 font-semibold text-sm text-amber-600 dark:text-amber-400">
                <Clock className="w-4 h-4" />
                Stop Anytime & Retention Policy
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                You may tap "Stop Sharing" at any time to terminate live updates immediately. Stopped and expired records are automatically purged according to the configured retention schedule.
              </p>
            </div>
          </div>

          <section className="space-y-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              1. What Information We Collect
            </h2>
            <p>
              When you voluntarily share your location through a unique sharing link, the application collects the GPS coordinates (latitude, longitude, and accuracy radius in meters) provided by your browser's Geolocation API, along with timestamps of consent and updates.
            </p>

            <h2 className="text-base font-semibold text-slate-900 dark:text-white pt-2">
              2. How Live Updates Work
            </h2>
            <p>
              If you keep "Enable live location updates" checked, the page uses <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-xs">navigator.geolocation.watchPosition()</code> over an encrypted WebSocket connection while the tab remains open. Updates stop immediately when you click <strong>Stop Sharing</strong>, close the page, or when the sharing link expires or is revoked.
            </p>

            <h2 className="text-base font-semibold text-slate-900 dark:text-white pt-2">
              3. Access & Security Controls
            </h2>
            <p>
              Shared locations are visible exclusively to authenticated administrators over JWT-protected APIs and authenticated Socket.IO channels. Sharing links use cryptographically random 256-bit tokens hashed with SHA-256 on the server.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
