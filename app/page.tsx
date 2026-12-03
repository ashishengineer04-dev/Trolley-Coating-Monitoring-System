"use client";

import Image from "next/image";
import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type Trolley = { id: number; trolley_no: string; paint_type: "G" | "M"; entered_at: string; moved_at: string | null };
type User = { id: number; username: string; role: "admin" | "user" };
const timeFmt = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });
const dateFmt = { format: (date: Date) => new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" }).format(date).replaceAll("/", "-") };
const formatDate = (date: Date) => dateFmt.format(date).replaceAll("/", "-");
const paintName = (p: string) => p === "G" ? "G – Geomet" : "M – Magni";
const dateInputValue = (date: Date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

export default function Home() {
  const [rows, setRows] = useState<Trolley[]>([]);

  const [me, setMe] = useState<User | null>(null);
  const [clock, setClock] = useState(new Date());
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [loginName, setLoginName] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [trolleyNo, setTrolleyNo] = useState("");
  const [paint, setPaint] = useState<"G" | "M">("G");
  const [search, setSearch] = useState("");
  const [action, setAction] = useState<{ kind: "delete" | "move"; row: Trolley } | null>(null);
  const [actionPassword, setActionPassword] = useState("");
  const [actionError, setActionError] = useState("");
  const [showUsers, setShowUsers] = useState(false);
  const [registeredUsers, setRegisteredUsers] = useState<User[]>([]);
  const [userListLoading, setUserListLoading] = useState(false);
  const [userListError, setUserListError] = useState("");
  const [userFormError, setUserFormError] = useState("");
  const [userFormSuccess, setUserFormSuccess] = useState("");
  const [newUser, setNewUser] = useState("");
  const [newUserPassword, setNewUserPassword] = useState("");

  const refresh = useCallback(async () => {
    const session = await fetch("/api/auth/session").then(r => r.json());
    setMe(session.user ?? null);
    if (session.user) {
      const activeResponse = await fetch("/api/trolleys");
      const activeData = await activeResponse.json();
      setRows(Array.isArray(activeData) ? activeData : []);
    } else { setRows([]); }
    setLoading(false);
  }, []);
  useEffect(() => { void refresh(); setClock(new Date()); const timer = setInterval(() => setClock(new Date()), 1000); return () => clearInterval(timer); }, [refresh]);

  const elapsed = (row: Trolley) => Math.max(0, (clock.getTime() - new Date(row.entered_at).getTime()) / 3_600_000);
  const visibleRows = useMemo(() => rows.filter(r => r.trolley_no.toLowerCase().includes(search.toLowerCase())), [rows, search]);
  const stats = useMemo(() => ({ total: rows.filter(r => !r.moved_at).length, ready: rows.filter(r => !r.moved_at && elapsed(r) > 1 && elapsed(r) < 5).length, curing: rows.filter(r => !r.moved_at && elapsed(r) <= 1).length, over: rows.filter(r => !r.moved_at && elapsed(r) >= 5).length, magni: rows.filter(r => !r.moved_at && r.paint_type === "M").length, geomet: rows.filter(r => !r.moved_at && r.paint_type === "G").length }), [rows, clock]);
  const signIn = async (e: FormEvent) => { e.preventDefault(); setMessage(""); const r = await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: loginName, password: loginPassword }) }); const d = await r.json(); if (!r.ok) return setMessage(d.error || "Sign in failed."); setLoginPassword(""); await refresh(); };
  const signOut = async () => { await fetch("/api/auth/logout", { method: "POST" }); setMe(null); setRows([]); };
  const addTrolley = async (e: FormEvent) => { e.preventDefault(); setMessage(""); const r = await fetch("/api/trolleys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trolleyNo, paint }) }); const d = await r.json(); if (!r.ok) return setMessage(d.error || "Could not save trolley."); setTrolleyNo(""); await refresh(); setMessage("Trolley entry saved."); };
  const runAction = async (e: FormEvent) => {
    e.preventDefault();
    if (!action) return;
    const actionKind = action.kind;
    const isAdminOverride = actionKind === "move" && me?.role === "admin" && !canOperatorMove(action.row);
    const response = await fetch("/api/trolleys/" + action.row.id, {
      method: actionKind === "delete" ? "DELETE" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: actionPassword })
    });
    const result = await response.json();
    if (!response.ok) return setActionError(result.error || "Action could not be completed.");
    setAction(null); setActionPassword(""); setActionError("");
    await refresh();
    setMessage(actionKind === "move"
      ? isAdminOverride ? "Admin moved the trolley outside the cooling window. It is now in the Moved Trolleys Report." : "Trolley moved to the Moved Trolleys Report."
      : "Trolley entry deleted.");
  };  const loadRegisteredUsers = async () => { setUserListLoading(true); setUserListError(""); try { const r = await fetch("/api/users"); const d = await r.json(); if (!r.ok) setUserListError(d.error || "Could not load users."); else setRegisteredUsers(Array.isArray(d) ? d : []); } catch { setUserListError("Could not connect to user management."); } finally { setUserListLoading(false); } };
  const openUserModal = () => { setUserFormError(""); setUserFormSuccess(""); setShowUsers(true); void loadRegisteredUsers(); };
  const createUser = async (e: FormEvent) => { e.preventDefault(); setUserFormError(""); setUserFormSuccess(""); const r = await fetch("/api/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: newUser, password: newUserPassword }) }); const d = await r.json(); if (!r.ok) return setUserFormError(d.error || "Could not create user."); setNewUser(""); setNewUserPassword(""); setUserFormSuccess("User created."); await loadRegisteredUsers(); };
  const deleteUser = async (user: User) => { if (!window.confirm("Delete the account for " + user.username + "?")) return; setUserListError(""); setUserFormSuccess(""); const r = await fetch("/api/users?id=" + user.id, { method: "DELETE" }); const d = await r.json(); if (!r.ok) return setUserListError(d.error || "Could not delete user."); setRegisteredUsers(current => current.filter(item => item.id !== user.id)); setUserFormSuccess("User " + user.username + " was deleted."); };
  const closeUserModal = () => { setShowUsers(false); setNewUser(""); setNewUserPassword(""); setUserFormError(""); setUserFormSuccess(""); setUserListError(""); };
  const ageLabel = (row: Trolley) => { const minutes = Math.floor(elapsed(row) * 60); return `${Math.floor(minutes / 60).toString().padStart(2, "0")}:${(minutes % 60).toString().padStart(2, "0")}`; };
  const milestone = (row: Trolley, hour: number) => elapsed(row) < hour - 1 ? "---" : elapsed(row) < hour ? "Curing" : `${hour} Hrs Over`;
  const canOperatorMove = (row: Trolley) => elapsed(row) > 1 && elapsed(row) < 5;
  const status = (row: Trolley) => row.moved_at ? "Moved" : elapsed(row) <= 1 ? "Curing" : elapsed(row) < 5 ? "Ready to move" : "Don't Move";

  if (loading) return <main className="loading">Loading cooling monitor…</main>;
  if (!me) return <main className="login-screen"><section className="login-card"><Image className="login-logo" src="/sks-logo.png" alt="SKS Fasteners Ltd. logo" width={240} height={67} priority /><p className="eyebrow">SKS FASTENERS LTD.</p><h1>Trolley Cooling Monitor</h1><p className="muted">Sign in to manage trolley cooling and movement.</p><form onSubmit={signIn} className="stack"><label>Username<input autoComplete="username" value={loginName} onChange={e => setLoginName(e.target.value)} required /></label><label>Password<input type="password" autoComplete="current-password" value={loginPassword} onChange={e => setLoginPassword(e.target.value)} required /></label><button className="primary">Sign in <span>→</span></button></form>{message && <p className="notice">{message}</p>}<p className="small-note">Ask your administrator for an account.</p></section></main>;

  return <main className="app-shell">
    <header className="topbar"><div className="header-logo"><Image src="/sks-logo.png" alt="SKS Fasteners Ltd. logo" width={200} height={58} priority /></div><div className="header-brand"><div className="company">SKS FASTENERS LTD.</div><div className="project-name">Shot Blasting Trolley Cooling & Coating Management System</div></div><div className="top-right"><div className="profile"><span className="avatar">{me.username.slice(0,1).toUpperCase()}</span><span>{me.username}<small>{me.role === "admin" ? "Administrator" : "User"}</small></span><button className="quiet" type="button" onClick={signOut}>Sign out</button></div></div></header>
    <div className="main-content"><nav className="report-nav" aria-label="Trolley reports"><Link className="report-nav-link active" href="/"><span className="report-nav-icon" aria-hidden="true">◫</span>Cooling Monitor</Link><Link className="report-nav-link" href="/moved-trolleys"><span className="report-nav-icon" aria-hidden="true">↗</span>Moved Trolleys</Link><Link className="report-nav-link" href="/deleted-trolleys"><span className="report-nav-icon" aria-hidden="true">⌫</span>Deleted Trolleys</Link><Link className="report-nav-link" href="/coating-tracker"><span className="report-nav-icon" aria-hidden="true">◷</span>Coating Tracker</Link><Link className="report-nav-link" href="/coating-report"><span className="report-nav-icon" aria-hidden="true">▤</span>Coating Report</Link></nav><div className="welcome-row"><div><p className="eyebrow">PRODUCTION FLOOR / COOLING BAY</p><h1>Cooling overview</h1><p className="muted">Track every trolley from Shot blasting exit to the next operation.</p></div><div className="current-clock"><span>System date</span><strong>{formatDate(clock)}</strong><span>System time</span><strong>{timeFmt.format(clock)}</strong></div></div>
    <section className="stats-grid"><article className="stat-card"><span className="stat-icon">▤</span><span className="stat-label">In cooling bay</span><strong>{stats.total}</strong><small>Active trolley records</small></article><article className="stat-card"><span className="stat-icon green">✓</span><span className="stat-label">Ready to move</span><strong>{stats.ready}</strong><small>Between 1 and 5 hours</small></article><article className="stat-card"><span className="stat-icon amber">◷</span><span className="stat-label">Still curing</span><strong>{stats.curing}</strong><small>1 hour or less</small></article><article className="stat-card"><span className="stat-icon red">!</span><span className="stat-label">Time over</span><strong>{stats.over}</strong><small>5 hours or more</small></article><article className="stat-card"><span className="stat-icon amber">M</span><span className="stat-label">M – Magni trolleys</span><strong>{stats.magni}</strong><small>Active table records</small></article><article className="stat-card"><span className="stat-icon green">G</span><span className="stat-label">G – Geomet trolleys</span><strong>{stats.geomet}</strong><small>Active table records</small></article></section>
    <section className="content-grid"><div className="panel entry-panel"><div className="panel-title"><div><p className="eyebrow">NEW RECORD</p><h2>Trolley entry form</h2></div><span className="step-badge">01</span></div><p className="muted">Record the trolley as soon as it leaves shot blasting.</p><form onSubmit={addTrolley} className="stack"><label>Trolley number<input placeholder="e.g. 20" maxLength={40} value={trolleyNo} onChange={e => setTrolleyNo(e.target.value)} required /></label><label>Paint type<select value={paint} onChange={e => setPaint(e.target.value as "G" | "M")}><option value="G">G – Geomet</option><option value="M">M – Magni</option></select></label><div className="auto-fields"><div><span>System date</span><input className="system-date" type="date" value={dateInputValue(clock)} readOnly aria-label="System date" /></div><div><span>Entry time</span><strong>{timeFmt.format(clock)}</strong></div></div><button className="primary">Save trolley entry <span>＋</span></button></form><div className="rule-note"><span>i</span><p>Operators may move only after <b>1 hour</b> and before <b>5 hours</b> have elapsed. Admins can override this window.</p></div></div>
    <div className="panel report-panel"><div className="panel-title report-title"><div><p className="eyebrow">LIVE REPORT</p><h2>Trolley cooling report <span className="record-count">{rows.length} records</span></h2></div>{me.role === "admin" && <button className="secondary" onClick={openUserModal}>Manage User</button>}</div><div className="table-toolbar"><label className="search-box"><span>⌕</span><input placeholder="Search trolley number…" value={search} onChange={e => setSearch(e.target.value)} /></label><span className="refresh-label"><i /> Live updates</span></div>{message && <div className="notice inline-notice">{message}</div>}
      <div className="table-wrap"><table><thead><tr><th>ID</th><th>Trolley No.</th><th>Paint Type</th><th>Date</th><th>Time</th><th>Elapsed</th><th>&lt; 1 Hr</th><th>1–2 Hrs</th><th>2–3 Hrs</th><th>3–4 Hrs</th><th>4–5 Hrs</th><th>Status / action</th></tr></thead><tbody>{visibleRows.length === 0 ? <tr><td colSpan={12} className="empty-state">{rows.length ? "No trolley numbers match your search." : "No trolley entries yet. Add the first one using the form."}</td></tr> : visibleRows.map(row => <tr key={row.id}><td className="id-cell">{row.id.toString().padStart(3,"0")}</td><td className="trolley-cell">{row.trolley_no}</td><td><span className={`paint-tag paint-${row.paint_type.toLowerCase()}`}>{row.paint_type}</span><span className="paint-full">{paintName(row.paint_type)}</span></td><td>{dateFmt.format(new Date(row.entered_at))}</td><td>{timeFmt.format(new Date(row.entered_at))}</td><td className="elapsed">{ageLabel(row)}</td>{[1,2,3,4,5].map(hour => { const label = milestone(row,hour); const tone = label === "Curing" ? "flag-curing" : label.endsWith("Hrs Over") ? "flag-over" : "flag-empty"; return <td key={hour}><span className={"hour-flag " + tone}>{label}</span></td>; })}<td><div className="row-actions"><span className={`status-pill status-${status(row).toLowerCase().replaceAll(" ","-").replaceAll("'","")}`}>{status(row)}</span><button aria-label={me.role === "admin" && status(row) === "Don't Move" ? "Move trolley to Moved Trolleys Report" : "Move trolley"} title={me.role === "admin" && !canOperatorMove(row) ? "Admin override: move to Moved Trolleys Report" : canOperatorMove(row) ? "Move trolley" : "Operators can move only after 1 hour and before 5 hours"} disabled={me.role !== "admin" && !canOperatorMove(row)} className="icon-button" onClick={() => { setAction({kind:"move",row}); setActionPassword(""); }}>↗</button>{me.role === "admin" && <button aria-label="Delete trolley" title="Delete trolley" className="icon-button danger" onClick={() => { setAction({kind:"delete",row}); setActionPassword(""); }}>⌫</button>}</div></td></tr>)}</tbody></table></div><div className="table-foot"><span>Showing <b>{visibleRows.length}</b> of <b>{rows.length}</b> trolley entries</span><span><i className="legend-yellow" /> Curing / hours over</span></div>
    </div></section>
    {showUsers && me.role === "admin" && <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) closeUserModal(); }}><form className="modal user-modal" role="dialog" aria-modal="true" aria-labelledby="add-user-title" onSubmit={createUser}><button type="button" className="modal-close" aria-label="Close" onClick={closeUserModal}>×</button><div className="modal-icon">＋</div><p className="eyebrow">ACCESS CONTROL</p><h2 id="add-user-title">Manage User</h2><p className="muted">Add an account or remove a regular user.</p>{userFormError && <p className="action-error">{userFormError}</p>}{userFormSuccess && <p className="user-success">{userFormSuccess}</p>}<div className="stack user-modal-fields"><label>Username<input autoFocus value={newUser} onChange={event => setNewUser(event.target.value)} minLength={3} required /></label><label>Password<input type="password" autoComplete="new-password" value={newUserPassword} onChange={event => setNewUserPassword(event.target.value)} minLength={10} required /></label></div><div className="modal-actions"><button type="submit" className="primary">Add User</button><button type="button" className="secondary" onClick={closeUserModal}>Cancel</button></div><section className="user-list-section"><div className="user-list-heading"><h3>Registered users</h3><span className="record-count">{registeredUsers.length}</span></div><p className="password-note">Passwords are protected and cannot be viewed.</p>{userListError && <p className="action-error">{userListError}</p>}{userListLoading ? <p className="muted">Loading registered users…</p> : registeredUsers.length === 0 ? <p className="muted">No registered users found.</p> : <div className="managed-users-list">{registeredUsers.map(user => <div className="managed-user-row" key={user.id}><div className="managed-user-identity"><span className="avatar">{user.username.slice(0,1).toUpperCase()}</span><span><b>{user.username}</b><small>{user.role === "admin" ? "Administrator" : "User"}</small></span></div><div className="managed-password"><span>Password</span><b>Protected</b></div>{user.role !== "admin" ? <button type="button" className="user-remove" onClick={() => void deleteUser(user)}>Delete</button> : <span className="role-tag">Admin</span>}</div>)}</div>}</section></form></div>}
    <footer><span className="footer-left">SKS FASTENERS LTD. <b>·</b> Shot Blasting Trolley Cooling & Coating Management System</span><span className="footer-center">Created By - Ashish Bhuskat</span><span className="footer-right">Cooling window: <b>1–5 hours</b></span></footer></div>
    {action && <div className="modal-backdrop" onMouseDown={e => { if(e.target === e.currentTarget) { setAction(null); setActionError(""); } }}><form className="modal" onSubmit={runAction}><button type="button" className="modal-close" onClick={()=>{setAction(null);setActionError("");}}>×</button><div className="modal-icon">{action.kind === "move" ? "↗" : "⌫"}</div><p className="eyebrow">{action.kind === "move" ? "MOVE TROLLEY" : "DELETE ENTRY"}</p><h2>{action.kind === "move" ? `Move ${action.row.trolley_no}?` : `Delete ${action.row.trolley_no}?`}</h2><p className="muted">{action.kind === "move" ? me.role === "admin" && !canOperatorMove(action.row) ? "Admin override: this trolley will be moved to the Moved Trolleys Report despite the cooling window. Enter the move password to continue." : "Elapsed cooling time: " + ageLabel(action.row) + ". Enter the move password to continue." : "This removes the entry from the report. Enter the delete password to continue."}</p>{actionError && <p className="action-error">{actionError}</p>}<label>Action password<input autoFocus type="password" value={actionPassword} onChange={e=>setActionPassword(e.target.value)} required /></label><button className={action.kind === "delete" ? "primary delete-primary" : "primary"}>{action.kind === "move" ? "Confirm move" : "Confirm delete"}</button></form></div>}
  </main>;
}
