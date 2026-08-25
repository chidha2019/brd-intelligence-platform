import { useState, type FormEvent } from 'react'
import {
  ArrowRight,
  Database,
  Eye,
  EyeOff,
  Fingerprint,
  GitBranch,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { BrandLockup } from './BrandLockup'

export function Login({ onLogin }: { onLogin: (name: string) => void }) {
  const [email, setEmail] = useState('admin@datagovernance.ai')
  const [password, setPassword] = useState('Demo@123')
  const [visible, setVisible] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!email.includes('@') || password.length < 6) {
      setError('Enter a valid email address and a password of at least six characters.')
      return
    }

    setError('')
    setLoading(true)
    window.setTimeout(() => onLogin(email.split('@')[0] === 'admin' ? 'Admin' : email.split('@')[0]), 550)
  }

  return (
    <main className="login-screen">
      <div className="login-grid" />
      <section className="login-brand-side">
        <BrandLockup />
        <div className="login-story">
          <div className="story-pill"><Sparkles size={14} /> Intelligent governance orchestration</div>
          <h1>Your data deserves<br /><span>a command center.</span></h1>
          <p>Connect business intent to trusted data, governed decisions, and production-ready pipelines in one continuous experience.</p>

          <div className="orbit-card">
            <div className="orbit-head"><span>LIVE GOVERNANCE GRAPH</span><span className="live-label"><i /> ALL SYSTEMS NOMINAL</span></div>
            <div className="orbit-scene">
              <div className="orbit-ring orbit-ring-one" />
              <div className="orbit-ring orbit-ring-two" />
              <div className="orbit-core"><ShieldCheck size={30} /></div>
              <div className="orbit-node orbit-node-a"><Database size={17} /></div>
              <div className="orbit-node orbit-node-b"><GitBranch size={17} /></div>
              <div className="orbit-node orbit-node-c"><Fingerprint size={17} /></div>
            </div>
            <div className="orbit-stats"><div><strong>98.4%</strong><span>Trust score</span></div><div><strong>11</strong><span>Live datasets</span></div><div><strong>64</strong><span>Governed assets</span></div></div>
          </div>
        </div>
        <div className="login-footer-note">Trusted enterprise controls · Human-in-the-loop approvals · Full audit evidence</div>
      </section>

      <section className="login-form-side">
        <div className="login-form-card">
          <div className="login-card-icon"><LockKeyhole size={23} /></div>
          <div className="eyebrow">ENTERPRISE WORKSPACE</div>
          <h2>Welcome back</h2>
          <p className="login-subtitle">Sign in to your governance command center.</p>

          <form onSubmit={submit}>
            <label htmlFor="email">Work email</label>
            <div className="input-shell"><Mail size={17} /><input id="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} /></div>
            <div className="password-label"><label htmlFor="password">Password</label><span>Need help?</span></div>
            <div className="input-shell"><LockKeyhole size={17} /><input id="password" autoComplete="current-password" type={visible ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} /><button type="button" className="visibility-button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Hide password' : 'Show password'}>{visible ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
            {error && <div className="form-error">{error}</div>}
            <button className="login-submit" type="submit" disabled={loading}>{loading ? 'Opening your workspace…' : 'Access command center'}<ArrowRight size={18} /></button>
          </form>

          <div className="demo-credentials"><div><Sparkles size={15} /> DEMO ACCESS</div><span>admin@datagovernance.ai</span><code>Demo@123</code></div>
          <div className="security-note"><ShieldCheck size={15} /> Demo authentication only · Replace with your enterprise identity provider</div>
        </div>
      </section>
    </main>
  )
}
