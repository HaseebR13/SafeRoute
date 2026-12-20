import React, { useCallback, useState } from 'react';
import { AppShell } from '../app-shell/index.js';
import {
  Alert,
  Card,
  EmptyState,
  LoadingState,
  dataApi,
  usePolling,
  formatDateTime,
} from '../../shared/index.js';

export function AdminPage() {
  const [board, setBoard] = useState(null);
  const [users, setUsers] = useState([]);
  const [audit, setAudit] = useState([]);
  const [mapData, setMapData] = useState({ sites: [] });
  const [loading, setLoading] = useState(true);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [tab, setTab] = useState('users');
  const [notice, setNotice] = useState({ tone: 'info', text: '' });

  // Account creation / edit state
  const [newUser, setNewUser] = useState({ username: '', password: '', role: 'Dispatcher', resourceId: '' });
  const [editingUser, setEditingUser] = useState(null);

  // Resource creation state
  const [newUnit, setNewUnit] = useState({ label: '', node: '' });
  const [newHospital, setNewHospital] = useState({ label: '', node: '', beds: 10, er: true });

  // City graph upload state
  const [graphJson, setGraphJson] = useState('');
  const [graphFileName, setGraphFileName] = useState('');

  const load = useCallback(async () => {
    try {
      const [b, u, a, m] = await Promise.all([
        dataApi.getBoard(),
        dataApi.getUsers(),
        dataApi.getAudit(),
        dataApi.getMap(),
      ]);
      setBoard(b);
      setUsers(Array.isArray(u) ? u : []);
      setAudit(Array.isArray(a) ? a : []);
      setMapData(m);
      setLastSyncAt(new Date().toISOString());
      if (!newUnit.node && m.sites.length) setNewUnit((p) => ({ ...p, node: m.sites[0].id }));
      if (!newHospital.node && m.sites.length) setNewHospital((p) => ({ ...p, node: m.sites[0].id }));
    } catch {
      // Offline banner displayed by AppShell.
    } finally {
      setLoading(false);
    }
  }, [newUnit.node, newHospital.node]);

  usePolling(load, { intervalMs: 5000 });

  async function handleCreateUser(e) {
    e.preventDefault();
    if (!newUser.username.trim() || newUser.password.length < 12) {
      setNotice({ tone: 'error', text: 'Enter a username and a password of at least 12 characters.' });
      return;
    }
    try {
      await dataApi.createUser(newUser);
      setNewUser({ username: '', password: '', role: 'Dispatcher', resourceId: '' });
      setNotice({ tone: 'success', text: `Account "${newUser.username}" created.` });
      await load();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    }
  }

  async function handleSaveUserEdit(e) {
    e.preventDefault();
    if (!editingUser) return;
    try {
      await dataApi.editUser(editingUser.username, editingUser);
      setNotice({ tone: 'success', text: `Updated account "${editingUser.username}".` });
      setEditingUser(null);
      await load();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    }
  }

  async function handleToggleUserActive(account) {
    try {
      await dataApi.editUser(account.username, {
        role: account.role,
        active: !account.active,
        resourceId: account.resourceId,
        password: null,
        revision: account.revision,
      });
      setNotice({
        tone: 'success',
        text: `${account.username} is now ${account.active ? 'deactivated' : 'active'}.`,
      });
      await load();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    }
  }

  async function handleAddUnit(e) {
    e.preventDefault();
    if (newUnit.label.trim().length < 2 || !newUnit.node) {
      setNotice({ tone: 'error', text: 'Enter a unit name (2+ characters) and starting location.' });
      return;
    }
    try {
      await dataApi.addUnit(newUnit);
      setNewUnit((p) => ({ ...p, label: '' }));
      setNotice({ tone: 'success', text: 'Ambulance unit added.' });
      await load();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    }
  }

  async function handleToggleUnit(unit) {
    try {
      await dataApi.setUnitAvailability(unit.id, !unit.available);
      setNotice({
        tone: 'success',
        text: `${unit.id} marked ${unit.available ? 'off duty' : 'available'}.`,
      });
      await load();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    }
  }

  async function handleAddHospital(e) {
    e.preventDefault();
    if (newHospital.label.trim().length < 2 || !newHospital.node) {
      setNotice({ tone: 'error', text: 'Enter a hospital name (2+ characters) and location.' });
      return;
    }
    try {
      await dataApi.addHospital(newHospital);
      setNewHospital((p) => ({ ...p, label: '', beds: 10, er: true }));
      setNotice({ tone: 'success', text: 'Hospital added.' });
      await load();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    }
  }

  async function handleModelChange(model) {
    try {
      await dataApi.setActiveModel(model);
      setNotice({
        tone: model === 'static' ? 'warning' : 'success',
        text: 'Traffic speed source updated.',
      });
      await load();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    }
  }

  async function handleGraphFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setGraphFileName(file.name);
    const text = await file.text();
    setGraphJson(text);
  }

  async function handleGraphUpload(e) {
    e.preventDefault();
    let parsed;
    try {
      parsed = JSON.parse(graphJson);
    } catch {
      setNotice({ tone: 'error', text: 'Please provide valid JSON for the city map update.' });
      return;
    }
    try {
      const counts = await dataApi.uploadGraphPatch(parsed);
      setNotice({
        tone: 'success',
        text: `City map updated (${counts?.sites ?? 0} locations, ${counts?.roads ?? 0} roads).`,
      });
      setGraphJson('');
      setGraphFileName('');
      await load();
    } catch (err) {
      setNotice({ tone: 'error', text: err.message });
    }
  }

  const units = board?.units || [];
  const hospitals = board?.hospitals || [];

  return (
    <AppShell lastSyncAt={lastSyncAt} onRefresh={load}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">System Administration</h1>
            <p className="text-sm text-slate-500">
              Manage staff accounts, ambulances, hospitals, traffic speed sources, city maps, and activity logs.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              ['users', 'Accounts'],
              ['resources', 'Fleet & Hospitals'],
              ['map', 'Traffic & City Map'],
              ['audit', 'Activity Log'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  tab === id
                    ? 'bg-[#1D4ED8] text-white'
                    : 'border border-[#E2E8F0] bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <Alert tone={notice.tone} message={notice.text} />

        {loading && !board ? (
          <LoadingState label="Connecting to admin workspace…" />
        ) : (
          <>
            {tab === 'users' && (
              <div className="grid gap-6 lg:grid-cols-3">
                <Card title="User Accounts" subtitle="Edit roles, linked resources, or deactivate accounts" className="lg:col-span-2">
                  {users.length === 0 ? (
                    <EmptyState title="No accounts loaded" description="User accounts will appear once connected to the API." />
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#E2E8F0] text-slate-500">
                            <th className="py-2 pr-3 font-semibold">Username</th>
                            <th className="py-2 px-3 font-semibold">Role</th>
                            <th className="py-2 px-3 font-semibold">Linked Unit / Hospital</th>
                            <th className="py-2 px-3 font-semibold">Status</th>
                            <th className="py-2 pl-3 font-semibold text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                          {users.map((u) => (
                            <tr key={u.username}>
                              <td className="py-2.5 pr-3 font-semibold text-slate-900">{u.username}</td>
                              <td className="py-2.5 px-3 text-slate-700">{u.role}</td>
                              <td className="py-2.5 px-3 text-slate-600">{u.resourceId || '—'}</td>
                              <td className="py-2.5 px-3">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                                    u.active ? 'bg-[#059669]/10 text-[#059669]' : 'bg-slate-100 text-slate-500'
                                  }`}
                                >
                                  {u.active ? 'Active' : 'Inactive'}
                                </span>
                              </td>
                              <td className="py-2.5 pl-3 text-right space-x-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingUser({ ...u, password: '' })}
                                  className="font-semibold text-[#1D4ED8] hover:underline"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleUserActive(u)}
                                  className="font-semibold text-[#DC2626] hover:underline"
                                >
                                  {u.active ? 'Deactivate' : 'Activate'}
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </Card>

                <Card title="Create Account" subtitle="Password must be 12–128 characters">
                  <form onSubmit={handleCreateUser} className="space-y-3">
                    <div>
                      <label htmlFor="new-user-name" className="block text-xs font-semibold text-slate-700">Username</label>
                      <input
                        id="new-user-name"
                        type="text"
                        value={newUser.username}
                        onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="new-user-pass" className="block text-xs font-semibold text-slate-700">Password</label>
                      <input
                        id="new-user-pass"
                        type="password"
                        value={newUser.password}
                        onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label htmlFor="new-user-role" className="block text-xs font-semibold text-slate-700">Role</label>
                      <select
                        id="new-user-role"
                        value={newUser.role}
                        onChange={(e) => setNewUser({ ...newUser, role: e.target.value, resourceId: '' })}
                        className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm"
                      >
                        <option value="Dispatcher">Dispatcher</option>
                        <option value="Driver">Driver</option>
                        <option value="Hospital">Hospital</option>
                        <option value="Admin">Admin</option>
                      </select>
                    </div>
                    {(newUser.role === 'Driver' || newUser.role === 'Hospital') && (
                      <div>
                        <label htmlFor="new-user-res" className="block text-xs font-semibold text-slate-700">
                          Linked {newUser.role === 'Driver' ? 'Ambulance' : 'Hospital'}
                        </label>
                        <select
                          id="new-user-res"
                          value={newUser.resourceId}
                          onChange={(e) => setNewUser({ ...newUser, resourceId: e.target.value })}
                          className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm"
                        >
                          <option value="">None</option>
                          {(newUser.role === 'Driver' ? units : hospitals).map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.id} — {r.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <button
                      type="submit"
                      className="w-full rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                    >
                      Create User
                    </button>
                  </form>
                </Card>
              </div>
            )}

            {tab === 'resources' && (
              <div className="grid gap-6 lg:grid-cols-2">
                <div className="space-y-4">
                  <Card title="Ambulance Fleet" subtitle="Toggle off-duty / available status">
                    {units.length === 0 ? (
                      <EmptyState title="No ambulances found" description="Add an ambulance unit below." />
                    ) : (
                      <div className="divide-y divide-[#E2E8F0] text-xs">
                        {units.map((u) => (
                          <div key={u.id} className="flex items-center justify-between py-2.5">
                            <div>
                              <span className="font-semibold text-slate-900">{u.id}</span> · {u.label}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleToggleUnit(u)}
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                u.available
                                  ? 'bg-[#059669]/10 text-[#059669]'
                                  : 'bg-slate-100 text-slate-600'
                              }`}
                            >
                              {u.available ? 'Available' : 'Off Duty'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>

                  <Card title="Add Ambulance" subtitle="Register a new vehicle on the city map">
                    <form onSubmit={handleAddUnit} className="space-y-3">
                      <input
                        type="text"
                        aria-label="Ambulance name"
                        placeholder="Ambulance label"
                        value={newUnit.label}
                        onChange={(e) => setNewUnit({ ...newUnit, label: e.target.value })}
                        className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm"
                      />
                      <select
                        aria-label="Starting location"
                        value={newUnit.node}
                        onChange={(e) => setNewUnit({ ...newUnit, node: e.target.value })}
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm"
                      >
                        <option value="">Select starting location</option>
                        {mapData.sites.map((s) => (
                          <option key={s.id} value={s.id}>{s.label || s.id}</option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                      >
                        Add Ambulance
                      </button>
                    </form>
                  </Card>
                </div>

                <div className="space-y-4">
                  <Card title="Hospitals" subtitle="Current ER status and free beds">
                    {hospitals.length === 0 ? (
                      <EmptyState title="No hospitals found" description="Add a hospital below." />
                    ) : (
                      <div className="divide-y divide-[#E2E8F0] text-xs">
                        {hospitals.map((h) => (
                          <div key={h.id} className="flex items-center justify-between py-2.5">
                            <div>
                              <span className="font-semibold text-slate-900">{h.id}</span> · {h.label}
                            </div>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                h.er ? 'bg-[#059669]/10 text-[#059669]' : 'bg-[#DC2626]/10 text-[#DC2626]'
                              }`}
                            >
                              {h.er ? `Open · ${h.beds} beds` : 'ER Closed'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>

                  <Card title="Add Hospital" subtitle="Create a hospital facility with initial ER beds">
                    <form onSubmit={handleAddHospital} className="space-y-3">
                      <input
                        type="text"
                        aria-label="Hospital name"
                        placeholder="Hospital name"
                        value={newHospital.label}
                        onChange={(e) => setNewHospital({ ...newHospital, label: e.target.value })}
                        className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm"
                      />
                      <select
                        aria-label="Hospital location"
                        value={newHospital.node}
                        onChange={(e) => setNewHospital({ ...newHospital, node: e.target.value })}
                        className="w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm"
                      >
                        <option value="">Select location</option>
                        {mapData.sites.map((s) => (
                          <option key={s.id} value={s.id}>{s.label || s.id}</option>
                        ))}
                      </select>
                      <div className="flex items-center gap-3">
                        <input
                          type="number"
                          aria-label="Initial free beds"
                          min={0}
                          max={1000}
                          value={newHospital.beds}
                          onChange={(e) => setNewHospital({ ...newHospital, beds: Number(e.target.value) })}
                          className="w-28 rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm"
                        />
                        <label className="flex items-center gap-2 text-xs text-slate-700">
                          <input
                            type="checkbox"
                            checked={newHospital.er}
                            onChange={(e) => setNewHospital({ ...newHospital, er: e.target.checked })}
                            className="accent-[#059669]"
                          />
                          ER Open
                        </label>
                      </div>
                      <button
                        type="submit"
                        className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
                      >
                        Add Hospital
                      </button>
                    </form>
                  </Card>
                </div>
              </div>
            )}

            {tab === 'map' && (
              <div className="grid gap-6 lg:grid-cols-2">
                <Card title="Traffic Speed Source" subtitle="Choose which speed source drives dispatch ETAs">
                  <div className="space-y-2.5">
                    {[
                      ['forest', 'Predicted Traffic Speeds', 'Uses the latest traffic forecast service'],
                      ['baseline', 'Historical Average Speeds', 'Uses historical time-of-day averages'],
                      ['static', 'Default Free-Flow Speeds', 'Fallback when traffic service is unavailable'],
                    ].map(([key, title, desc]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleModelChange(key)}
                        className={`w-full rounded-lg border p-3 text-left transition ${
                          board?.model === key
                            ? 'border-[#1D4ED8] bg-[#1D4ED8]/5 ring-1 ring-[#1D4ED8]/20'
                            : 'border-[#E2E8F0] hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-sm font-semibold text-slate-900">{title}</div>
                        <div className="text-xs text-slate-500">{desc}</div>
                      </button>
                    ))}
                  </div>
                </Card>

                <Card title="City Map Update" subtitle="Upload a JSON map patch to add or update locations and roads">
                  <form onSubmit={handleGraphUpload} className="space-y-3">
                    <label className="block">
                      <span className="text-xs font-semibold text-slate-700">JSON file</span>
                      <input
                        type="file"
                        accept=".json,application/json"
                        onChange={handleGraphFile}
                        className="mt-1 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#1D4ED8]/10 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#1D4ED8]"
                      />
                    </label>
                    {graphFileName && (
                      <p className="text-[11px] text-slate-500">Loaded: {graphFileName}</p>
                    )}
                    <textarea
                      rows={6}
                      aria-label="City map JSON payload"
                      value={graphJson}
                      onChange={(e) => setGraphJson(e.target.value)}
                      placeholder='{"sites": [], "roads": []}'
                      className="w-full rounded-lg border border-[#E2E8F0] px-3 py-2 font-mono text-xs"
                    />
                    <button
                      type="submit"
                      disabled={!graphJson.trim()}
                      className="rounded-lg bg-[#1D4ED8] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF] disabled:opacity-50"
                    >
                      Apply Map Update
                    </button>
                  </form>
                </Card>
              </div>
            )}

            {tab === 'audit' && (
              <Card title="Activity Log" subtitle="Recent dispatches, capacity changes, closures, and account updates">
                {audit.length === 0 ? (
                  <EmptyState title="No activity recorded yet" description="Actions performed across workspaces will appear here." />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] text-slate-500">
                          <th className="py-2 pr-3 font-semibold">Time (PKT)</th>
                          <th className="py-2 px-3 font-semibold">User</th>
                          <th className="py-2 px-3 font-semibold">Action</th>
                          <th className="py-2 px-3 font-semibold">Reference</th>
                          <th className="py-2 pl-3 font-semibold">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {audit.map((ev, idx) => (
                          <tr key={`${ev.time || idx}-${ev.reference || ''}-${idx}`}>
                            <td className="py-2.5 pr-3 text-slate-500">{formatDateTime(ev.time)}</td>
                            <td className="py-2.5 px-3 font-semibold text-slate-800">{ev.actor}</td>
                            <td className="py-2.5 px-3 text-slate-700">{ev.topic}</td>
                            <td className="py-2.5 px-3 font-mono text-[11px] text-[#1D4ED8]">{ev.reference}</td>
                            <td className="py-2.5 pl-3 text-slate-600">{ev.detail}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            )}
          </>
        )}
      </div>

      {/* Edit Account Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-label="Edit User Account"
        >
          <form
            onSubmit={handleSaveUserEdit}
            className="w-full max-w-md space-y-4 rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl"
          >
            <h3 className="text-base font-bold text-slate-900">Edit Account · {editingUser.username}</h3>
            <div>
              <label htmlFor="edit-role" className="block text-xs font-semibold text-slate-700">Role</label>
              <select
                id="edit-role"
                value={editingUser.role}
                onChange={(e) => setEditingUser({ ...editingUser, role: e.target.value, resourceId: '' })}
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm"
              >
                <option value="Dispatcher">Dispatcher</option>
                <option value="Driver">Driver</option>
                <option value="Hospital">Hospital</option>
                <option value="Admin">Admin</option>
              </select>
            </div>
            {(editingUser.role === 'Driver' || editingUser.role === 'Hospital') && (
              <div>
                <label htmlFor="edit-res" className="block text-xs font-semibold text-slate-700">
                  Linked {editingUser.role === 'Driver' ? 'Ambulance' : 'Hospital'}
                </label>
                <select
                  id="edit-res"
                  value={editingUser.resourceId || ''}
                  onChange={(e) => setEditingUser({ ...editingUser, resourceId: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#E2E8F0] bg-white px-3 py-2 text-sm"
                >
                  <option value="">None</option>
                  {(editingUser.role === 'Driver' ? units : hospitals).map((r) => (
                    <option key={r.id} value={r.id}>{r.id} — {r.label}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label htmlFor="edit-pass" className="block text-xs font-semibold text-slate-700">
                New Password (optional, leave blank to keep current)
              </label>
              <input
                id="edit-pass"
                type="password"
                value={editingUser.password}
                onChange={(e) => setEditingUser({ ...editingUser, password: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#E2E8F0] px-3 py-2 text-sm"
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={editingUser.active}
                onChange={(e) => setEditingUser({ ...editingUser, active: e.target.checked })}
                className="accent-[#059669]"
              />
              Account active
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded-lg border border-[#E2E8F0] px-3.5 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#1D4ED8] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1E40AF]"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
