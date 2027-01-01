import { useState } from 'react';
import { Link } from 'react-router-dom';
import PageShell from '../components/layout/PageShell';
import Input from '../components/common/Input';
import Button from '../components/common/Button';
import api from '../api/axios';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim()) {
      setError('Email is required');
      return;
    }

    setSubmitting(true);
    setError('');
    setMessage('');
    try {
      const { data } = await api.post('/auth/forgot-password', { email: email.trim() });
      setMessage(
        data.message ||
          'If an account with that email exists, a password reset link has been sent.'
      );
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Could not process request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageShell>
      <div className="mx-auto max-w-md overflow-hidden rounded-card border border-charcoal/15 bg-offwhite">
        <div className="bg-charcoal px-6 py-5 text-offwhite">
          <h1 className="text-xl font-semibold">Forgot password</h1>
          <p className="mt-1 text-xs text-offwhite/75">
            Enter your registered email to receive a reset link
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {error && (
            <p className="rounded-control border border-accent bg-accent/10 px-3 py-2 text-xs font-semibold text-charcoal">
              {error}
            </p>
          )}
          {message && (
            <p className="rounded-control border border-emerald-600/30 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
              {message}
            </p>
          )}

          <Input
            id="forgot-email"
            name="email"
            type="email"
            label="Email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setError('');
            }}
            placeholder="you@college.edu"
          />

          <Button type="submit" loading={submitting} className="w-full">
            Send reset link
          </Button>

          <p className="text-center text-xs text-charcoal/70">
            Remembered your password?{' '}
            <Link to="/login" className="font-semibold text-charcoal underline">
              Back to login
            </Link>
          </p>
        </form>
      </div>
    </PageShell>
  );
}
