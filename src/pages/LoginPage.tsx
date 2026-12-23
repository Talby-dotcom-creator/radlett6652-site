import React, { useState } from 'react';
import { Navigate, Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import AuthForm from '../components/AuthForm';
import { supabase } from '../lib/supabase';
import { LogIn } from 'lucide-react';

const field = "mt-1 w-full rounded-md border border-neutral-300 px-3 py-2";
const action = "w-full rounded-md bg-primary-600 px-4 py-3 text-white disabled:opacity-50";

function RecoveryForm({ completing }: { completing: boolean }) {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage('');
    setProblem('');
    setBusy(true);
    try {
      if (!completing) {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: window.location.origin + '/login?recovery=1',
        });
        if (error) throw error;
        setMessage('If this address is registered, a recovery link will be sent. Open it in this browser and choose a new password.');
      } else {
        if (!user || password.length < 12 || password !== confirmation) {
          setProblem('Choose at least 12 characters and enter the same password twice.');
          return;
        }
        const { data, error: identityError } = await supabase.auth.getUser();
        if (identityError || !data.user || data.user.id !== user.id) {
          setProblem('Your recovery session has expired. Request a new link.');
          return;
        }
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        setPassword('');
        setConfirmation('');
        const { error: signoutError } = await supabase.auth.signOut();
        if (signoutError) {
          setMessage('Password updated. Sign out and sign in again with the new password.');
          return;
        }
        navigate('/login?reset=1', { replace: true });
      }
    } catch {
      setProblem(completing ? 'The password could not be updated. Request a fresh recovery link or try again.' : 'The recovery email could not be requested. Please wait and try again.');
    } finally {
      setBusy(false);
    }
  }

  if (completing && loading) return <p role="status">Checking your recovery session…</p>;
  if (completing && !user) return <div className="space-y-4"><p>This recovery link is invalid or expired.</p><Link className="underline" to="/login?forgot=1">Request another link</Link></div>;

  return <form onSubmit={submit} className="space-y-4">
    {message && <p role="status" className="rounded bg-green-50 p-3 text-green-800">{message}</p>}
    {problem && <p role="alert" className="rounded bg-red-50 p-3 text-red-800">{problem}</p>}
    {completing ? <>
      <p>Set a new website password for <strong>{user?.email}</strong>.</p>
      <label className="block">New password (at least 12 characters)<input className={field} type="password" autoComplete="new-password" minLength={12} required value={password} onChange={e => setPassword(e.target.value)} /></label>
      <label className="block">Confirm new password<input className={field} type="password" autoComplete="new-password" minLength={12} required value={confirmation} onChange={e => setConfirmation(e.target.value)} /></label>
    </> : <>
      <p>Enter the email address registered with the Lodge website.</p>
      <label className="block">Email address<input className={field} type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} /></label>
    </>}
    <button className={action} disabled={busy || !!message} type="submit">{busy ? 'Please wait…' : completing ? 'Set new password' : 'Send recovery email'}</button>
    <Link className="block text-center underline" to="/login">Back to sign in</Link>
  </form>;
}

function EmailLinkForm() {
  const { user } = useAuth();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState('');
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || sent) return;
    setBusy(true);
    setProblem('');
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          shouldCreateUser: false,
          emailRedirectTo: window.location.origin + '/members/connect',
        },
      });
      if (error) throw error;
      setSent(true);
    } catch {
      setProblem('The sign-in link could not be requested. Check the email address and try again in a minute.');
    } finally {
      setBusy(false);
    }
  }
  return <form className="space-y-4" onSubmit={submit}>
    {user && <p className="rounded bg-amber-50 p-3 text-sm">Currently signed in as {user.email}. Open the new link from the inbox of the account you want to use.</p>}
    <p>Receive a one-time sign-in link in your registered email inbox. You do not need a website password.</p>
    <label className="block">Email address<input className={field} type="email" autoComplete="email" value={email} onChange={e => { setEmail(e.target.value); setSent(false); setProblem(''); }} disabled={busy} required /></label>
    {sent && <p role="status" className="rounded bg-green-50 p-3 text-green-800">If this address is registered, a link will be sent. Check your inbox and spam folder. Open only the most recent link.</p>}
    {problem && <p role="alert" className="rounded bg-red-50 p-3 text-red-800">{problem}</p>}
    <button className={action} disabled={busy || sent} type="submit">{busy ? 'Please wait…' : 'Send sign-in link'}</button>
    <Link className="block text-center underline" to="/login">Back to password sign-in</Link>
  </form>;
}

const LoginPage: React.FC = () => {
  const { user } = useAuth();
  const params = new URLSearchParams(useLocation().search);
  const completing = params.get('recovery') === '1';
  const requesting = params.get('forgot') === '1';
  const recovery = completing || requesting;
  const emailLink = params.get('email') === '1';
  if (user && !recovery && !emailLink) return <Navigate to="/members" replace />;

  return <div className="min-h-screen pt-36 pb-20 bg-neutral-50">
    <div className="container mx-auto px-4 md:px-6"><div className="max-w-md mx-auto">
      <div className="text-center mb-8">
        <div className="inline-flex items-center justify-center w-16 h-16 bg-primary-600 rounded-full mb-4"><LogIn className="w-8 h-8 text-white" /></div>
        <h1 className="text-3xl font-heading font-bold text-primary-600 mb-2">{completing ? 'Choose a new password' : requesting ? 'Recover your Lodge account' : emailLink ? 'Sign in with an email link' : 'Member Access'}</h1>
        {!recovery && !emailLink && <p className="text-neutral-600">Sign in to access the Members Area or create a new account</p>}
      </div>
      {params.get('expired') === '1' && <p className="mb-4 rounded bg-yellow-100 p-4">Your session expired. Please log in again.</p>}
      {params.get('reset') === '1' && <p className="mb-4 rounded bg-green-50 p-4 text-green-800">Password updated. Please sign in with your new password.</p>}
      <div className="bg-white rounded-lg p-6 shadow-medium">
        {recovery ? <RecoveryForm key={String(completing)} completing={completing} /> : emailLink ? <EmailLinkForm /> : <><AuthForm /><Link className="mt-4 block rounded-md bg-amber-200 px-4 py-3 font-semibold text-slate-900 text-center" to="/login?email=1">Sign in with an email link</Link><Link className="mt-4 block text-center underline text-primary-600" to="/login?forgot=1">Forgot your password?</Link></>}
      </div>
      {!recovery && !emailLink && <div className="mt-8 bg-white rounded-lg p-6 shadow-soft">
        <h3 className="font-heading font-semibold text-primary-600 mb-4">Member Area Features</h3>
        <ul className="space-y-3 text-sm text-neutral-600">
          <li><strong>Lodge Documents:</strong> Access important communications, bylaws, and forms</li>
          <li><strong>Meeting Minutes:</strong> Review records of past Lodge meetings</li>
          <li><strong>Member Directory:</strong> Connect with fellow Lodge members</li>
          <li><strong>Admin Tools:</strong> Manage content and member profiles (admin only)</li>
        </ul>
      </div>}
    </div></div>
  </div>;
};
export default LoginPage;
