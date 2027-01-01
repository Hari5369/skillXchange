import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import PageShell from '../components/layout/PageShell';
import Input from '../components/common/Input';
import Button from '../components/common/Button';
import api from '../api/axios';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') || '';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!token) {
      setError('Reset token is missing. Please request a new reset link.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      await api.post('/auth/reset-password', { token, password });
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Reset link is invalid or has expired');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageShell>
      <div className="mx-auto max-w-md overflow-hidden rounded-card border border-charcoal/15 bg-offwhite">
        <div className="bg-charcoal px-6 py-5 text-offwhite">
          <h1 className="text-xl font-semibold">Reset password</h1>
          <p className="mt-1 text-xs text-offwhite/75">
            Choose a new password for your SkillXchange account
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {error && (
            <p className="rounded-control border border-accent bg-accent/10 px-3 py-2 text-xs font-semibold text-charcoal">
              {error}
            </p>
          )}

          <Input
            id="new-password"
            name="password"
            type="password"
            label="New password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setError('');
            }}
            placeholder="Minimum 8 characters"
          />

          <Input
            id="confirm-password"
            name="confirmPassword"
            type="password"
            label="Confirm password"
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              setError('');
            }}
          />

          <Button type="submit" loading={submitting} className="w-full">
            Reset password
          </Button>

          <p className="text-center text-xs text-charcoal/70">
            <Link to="/login" className="font-semibold text-charcoal underline">
              Back to login
            </Link>
          </p>
        </form>
      </div>
    </PageShell>
  );
}
