import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MailX, CheckCircle2, AlertCircle, ArrowLeft, RefreshCw } from 'lucide-react';

export default function UnsubscribePage() {
  const [searchParams] = useSearchParams();
  const initialEmail = (searchParams.get('email') || '').trim();

  const [email, setEmail] = useState(initialEmail);
  const [status, setStatus] = useState<'idle' | 'submitting' | 'unsubscribed' | 'resubscribing' | 'resubscribed'>('idle');
  const [error, setError] = useState('');

  const handleUnsubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleaned)) {
      setError('Please enter a valid email address.');
      return;
    }

    setStatus('submitting');
    setError('');
    try {
      const response = await fetch('/api/public/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleaned }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Could not update your email preferences. Please try again.');
      }
      setEmail(cleaned);
      setStatus('unsubscribed');
    } catch (err: any) {
      setError(err?.message || 'Could not update your email preferences. Please try again.');
      setStatus('idle');
    }
  };

  const handleResubscribe = async () => {
    const cleaned = email.trim().toLowerCase();
    if (!cleaned) return;

    setStatus('resubscribing');
    setError('');
    try {
      const response = await fetch('/api/public/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleaned }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Could not re-subscribe right now. Please try again.');
      }
      setStatus('resubscribed');
    } catch (err: any) {
      setError(err?.message || 'Could not re-subscribe right now. Please try again.');
      setStatus('unsubscribed');
    }
  };

  return (
    <div className="min-h-[75vh] bg-gray-50">
      <section className="bg-primary-900 text-white pt-36 pb-16">
        <div className="max-w-xl mx-auto px-4 text-center">
          <span className="text-gold-400 font-bold uppercase tracking-widest text-xs sm:text-sm">
            Email Preferences
          </span>
          <h1 className="text-3xl sm:text-4xl font-serif font-bold text-white mt-2">
            Newsletter Unsubscribe
          </h1>
          <p className="text-gray-300 mt-3 text-sm sm:text-base">
            Manage your Sohibul Minsor Classic newsletter subscription below.
          </p>
        </div>
      </section>

      <div className="max-w-xl mx-auto px-4 -mt-8 pb-20">
        <div className="bg-white rounded-2xl shadow-md border border-gray-100 p-6 sm:p-8">
          {status === 'unsubscribed' || status === 'resubscribing' ? (
            <div className="text-center space-y-5">
              <div className="mx-auto w-14 h-14 rounded-full bg-green-50 text-green-600 flex items-center justify-center">
                <CheckCircle2 size={28} />
              </div>
              <div>
                <h2 className="text-xl font-bold text-primary-900">You have been unsubscribed</h2>
                <p className="text-sm text-gray-600 mt-2">
                  <span className="font-semibold text-primary-900">{email}</span> will no longer receive Sohibul Minsor Classic newsletter announcements.
                </p>
              </div>
              {error && (
                <p className="text-sm text-red-600 flex items-center justify-center gap-2">
                  <AlertCircle size={16} />
                  {error}
                </p>
              )}
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <Link
                  to="/"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-primary-900 text-white px-5 py-3 text-sm font-bold hover:bg-primary-800 transition-colors"
                >
                  <ArrowLeft size={16} />
                  Return to Homepage
                </Link>
                <button
                  type="button"
                  onClick={handleResubscribe}
                  disabled={status === 'resubscribing'}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-gray-200 text-gray-700 px-5 py-3 text-sm font-semibold hover:bg-gray-50 transition-colors disabled:opacity-60"
                >
                  <RefreshCw size={15} className={status === 'resubscribing' ? 'animate-spin' : ''} />
                  {status === 'resubscribing' ? 'Re-subscribing…' : 'Re-subscribe'}
                </button>
              </div>
            </div>
          ) : status === 'resubscribed' ? (
            <div className="text-center space-y-5">
              <div className="mx-auto w-14 h-14 rounded-full bg-amber-50 text-gold-600 flex items-center justify-center">
                <CheckCircle2 size={28} />
              </div>
              <div>
                <h2 className="text-xl font-bold text-primary-900">Welcome back!</h2>
                <p className="text-sm text-gray-600 mt-2">
                  <span className="font-semibold text-primary-900">{email}</span> has been re-subscribed to Sohibul Minsor Classic newsletter updates.
                </p>
              </div>
              <div className="pt-2">
                <Link
                  to="/"
                  className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-primary-900 text-white px-6 py-3 text-sm font-bold hover:bg-primary-800 transition-colors"
                >
                  <ArrowLeft size={16} />
                  Return to Homepage
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleUnsubscribe} noValidate className="space-y-5">
              <div>
                <label htmlFor="unsubscribe-email" className="block text-sm font-semibold text-gray-700 mb-1.5">
                  Email address
                </label>
                <input
                  id="unsubscribe-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-gray-200 px-4 py-3 text-primary-900 focus:outline-none focus:ring-2 focus:ring-gold-500"
                />
                <p className="text-xs text-gray-500 mt-1.5">
                  Enter the email address you used to subscribe. You will still receive essential messages related to active travel or visa applications.
                </p>
              </div>

              {error && (
                <p role="alert" className="text-sm text-red-600 flex items-center gap-2">
                  <AlertCircle size={16} />
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={status === 'submitting'}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-primary-900 text-white py-3 font-bold hover:bg-primary-800 transition-colors disabled:opacity-60"
              >
                <MailX size={18} />
                {status === 'submitting' ? 'Updating preference…' : 'Unsubscribe from Newsletter'}
              </button>

              <div className="text-center pt-1">
                <Link to="/" className="text-sm font-medium text-gold-600 hover:text-gold-700 transition-colors">
                  Keep my subscription and return to homepage
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
