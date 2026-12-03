"use client";

import { useEffect, useState } from "react";

type Account = { username: string; role: "admin" | "user" };

export default function AccountControl() {
  const [account, setAccount] = useState<Account | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    void fetch("/api/auth/session", { cache: "no-store" })
      .then(response => response.json())
      .then(data => setAccount(data.user || null))
      .catch(() => setAccount(null));
  }, []);

  async function signOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      window.location.assign("/");
    }
  }

  if (!account) return <div className="top-right account-loading" aria-live="polite">Loading account…</div>;
  return <div className="top-right">
    <div className="profile">
      <span className="avatar">{account.username.slice(0, 1).toUpperCase()}</span>
      <span className="account-name">{account.username}<small>{account.role === "admin" ? "Administrator" : "User"}</small></span>
      <button className="quiet" type="button" onClick={() => void signOut()} disabled={signingOut}>{signingOut ? "Signing out…" : "Sign out"}</button>
    </div>
  </div>;
}
