"use client";

import { FormEvent, useState } from "react";
import { ArrowRight, LockKeyhole } from "lucide-react";

export default function LoginPage() {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    const response = await fetch("/api/session", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) });
    const result = await response.json() as { ok?: boolean; error?: string };
    if (response.ok && result.ok) window.location.href = "/";
    else setError(result.error ?? "Could not unlock the dashboard.");
    setLoading(false);
  }

  return (
    <main className="login-page">
      <form className="login-card" onSubmit={submit}>
        <div className="brand-mark"><span>PB</span></div>
        <p className="eyeline">PRIVATE WORKSPACE</p>
        <h1>Unlock Curve Lab</h1>
        <p>Your Vercel access token protects market snapshots and the paper ledger.</p>
        <label htmlFor="token">Dashboard access token</label>
        <input id="token" type="password" value={token} onChange={(event) => setToken(event.target.value)} autoFocus required />
        {error && <p className="form-error">{error}</p>}
        <button className="primary-button" disabled={loading}>
          <LockKeyhole size={16} /> {loading ? "Checking…" : "Enter dashboard"} <ArrowRight size={16} />
        </button>
      </form>
    </main>
  );
}
