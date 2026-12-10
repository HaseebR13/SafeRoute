import React, { useEffect, useRef, useState } from 'react';
import {
  HeartIcon as Activity,
  InboxIcon as Inbox,
  XMarkIcon as X,
} from '@heroicons/react/24/outline';

import { Button as HeroButton } from '@heroui/button';

export async function api(path, body) {
  const response = await fetch(
    '/api' + path,
    body === undefined
      ? { cache: 'no-store' }
      : {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', 'X-SafeRoute-Request': '1' },
          body: JSON.stringify(body),
        },
  );
  const value = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/')) window.dispatchEvent(new Event('session-ended'));
    throw new Error(
      value?.error ||
        {
          401: 'Please sign in.',
          403: 'Your account cannot perform this action.',
          409: 'This record changed. Review its latest details.',
          429: 'Too many sign-in attempts. Try again in a minute.',
        }[response.status] ||
        'Unable to reach SafeRoute. Try again.',
    );
  }
  return value;
}
export const key = () => crypto.randomUUID();
export const time = (stamp) =>
  stamp
    ? new Date(stamp).toLocaleTimeString('en-GB', {
        timeZone: 'Asia/Karachi',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';
export const date = (stamp) =>
  stamp
    ? new Date(stamp).toLocaleDateString('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short' })
    : '—';
export const minute = (n) => (typeof n === 'number' ? n.toFixed(1) + ' min' : 'Unreachable');
export const stateName = (s) =>
  ({
    Registered: 'Queued',
    EnRoute: 'En route',
    AtScene: 'At scene',
    HospitalArrived: 'Hospital arrived',
    Reselect: 'New destination needed',
  })[s] || s;
export const closed = (i) => ['Closed', 'Cancelled'].includes(i.state);
export function Brand() {
  return (
    <div className="brand">
      <span className="brand-symbol">
        <Activity width={24} height={24} strokeWidth={2.6} />
      </span>
      <b>SafeRoute</b>
    </div>
  );
}
export function Pill({ children, tone = 'gray' }) {
  return (
    <span className={'pill ' + tone}>
      <i />
      {children}
    </span>
  );
}
export function State({ state }) {
  return (
    <Pill
      tone={
        state === 'Registered'
          ? 'amber'
          : state === 'Closed'
            ? 'green'
            : state === 'Cancelled'
              ? 'gray'
              : 'blue'
      }
    >
      {stateName(state)}
    </Pill>
  );
}
export function Severity({ level }) {
  return <span className={'severity s' + level}>P{level}</span>;
}
export function Empty({ title, children, icon: Icon = Inbox }) {
  return (
    <div className="empty">
      <span>
        <Icon width={23} height={23} />
      </span>
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}
export function Card({ title, detail, action, children, icon: Icon, className = '' }) {
  return (
    <section className={'card ' + className}>
      {title && (
        <header className="card-head">
          <div>
            {Icon && <Icon width={17} height={17} />}
            <h2>{title}</h2>
            {detail && <small>{detail}</small>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}
export function Dialog({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="dialog-inner">
        <header className="dialog-head">
          <h2>{title}</h2>
          <button aria-label="Close dialog" className="icon" onClick={onClose}>
            <X width={19} height={19} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function SiteSelect({ map, value, onChange, id = 'Location', ...props }) {
  const sorted = React.useMemo(
    () =>
      [...map.sites].sort(
        (a, b) => Number(a.id.startsWith('g')) - Number(b.id.startsWith('g')) || a.label.localeCompare(b.label),
      ),
    [map],
  );
  return (
    <select aria-label={id} value={value} onChange={(e) => onChange(e.target.value)} {...props}>
      {sorted.map((s) => (
        <option key={s.id} value={s.id}>
          {s.label}
        </option>
      ))}
    </select>
  );
}
export function useAction() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const lock = useRef(false);
  async function run(fn) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      return await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run, setError };
}
export function ErrorLine({ error }) {
  return error ? (
    <p role="alert" className="error">
      {error}
    </p>
  ) : null;
}
export function Button({ children, secondary = false, danger = false, disabled, type = 'submit', ...props }) {
  return (
    <HeroButton disableRipple disableAnimation type={type} isDisabled={disabled} className={danger ? 'danger' : secondary ? 'secondary' : 'primary'} {...props}>
      {children}
    </HeroButton>
  );
}
export function Header({ title, children, description }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      <div className="actions">{children}</div>
    </div>
  );
}
export function EventList({ events }) {
  return (
    <div className="event-list">
      {events.slice(0, 6).map((e, i) => (
        <div key={i} className="event">
          <span className="event-dot" />
          <div>
            <strong>{e.topic}</strong>
            <small>
              {e.reference} · {e.actor}
            </small>
          </div>
          <time>{time(e.time)}</time>
        </div>
      ))}
    </div>
  );
}
