import { ValidatedForm, Input, yup } from './forms.jsx';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  HeartIcon as Activity,
  TruckIcon as Ambulance,
  ArrowRightIcon as ArrowRight,
  ChartBarIcon as BarChart3,
  RectangleStackIcon as BedDouble,
  BuildingOffice2Icon as Building2,
  ChevronRightIcon as ChevronRight,
  ClipboardDocumentListIcon as ClipboardList,
  ClockIcon as Clock3,
  EyeIcon as Eye,
  EyeSlashIcon as EyeOff,
  BuildingOffice2Icon as Hospital,
  Squares2X2Icon as LayoutDashboard,
  QueueListIcon as ListOrdered,
  ArrowRightOnRectangleIcon as LogOut,
  MapPinIcon as MapPin,
  Bars3Icon as Menu,
  ChatBubbleLeftRightIcon as MessageSquare,
  PaperAirplaneIcon as Navigation,
  PlusIcon as Plus,
  AdjustmentsHorizontalIcon as Settings2,
  ShieldCheckIcon as ShieldCheck,
  UserCircleIcon as UserRound,
} from '@heroicons/react/24/outline';
import {
  api,
  Brand,
  Button,
  Card,
  closed,
  Empty,
  ErrorLine,
  EventList,
  Field,
  Header,
  Pill,
  time,
  useAction,
} from './common.jsx';
import MapCard, { SignInMap } from './Map.jsx';
import { CaseDetail, CaseList, Incidents, NewIncident } from './Incidents.jsx';
import { DriverDesk, HospitalDesk, ResourceLists } from './Workspaces.jsx';
import { Admin, Analytics, Assistant } from './Tools.jsx';

function Login({ signed }) {
  const a = useAction(),
    [show, showPass] = useState(false);
  return (
    <main className="login">
      <section className="login-art">
        <SignInMap />
        <div className="art-top">
          <Brand />
        </div>
        <div className="art-title">
          <div className="eyebrow">
            <span /> OPERATIONS PLATFORM
          </div>
          <h1>
            Emergency
            <br />
            response center.
          </h1>
        </div>
        <div className="art-foot">
          <MapPin width={15} height={15} />
          <span>Lahore service area</span>
          <span className="art-caption">Simulated route illustration</span>
        </div>
      </section>
      <section className="login-form">
        <div className="login-inner">
          <div className="login-icon">
            <ShieldCheck width={24} height={24} />
          </div>
          <h1>Sign in to SafeRoute</h1>
          <p>Access your dispatch, driver or hospital workspace.</p>
          <ValidatedForm
            initialValues={{ username: '', password: '' }}
            schema={yup.object({
              username: yup.string().trim().required('Enter your username.').max(40),
              password: yup.string().required('Enter your password.').max(128),
            })}
            onSubmit={(values) => a.run(async () => signed(await api('/auth/login', values)))}
          >
            <Field label="Username">
              <Input
                name="username"
                autoComplete="username"
                required
                maxLength={40}
                placeholder="Enter your username"
              />
            </Field>
            <Field label="Password">
              <div className="password">
                <Input
                  type={show ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  required
                  maxLength={128}
                  placeholder="Enter your password"
                />
                <button
                  type="button"
                  className="icon"
                  aria-label={show ? 'Hide password' : 'Show password'}
                  onClick={() => showPass(!show)}
                >
                  {show ? <EyeOff width={17} height={17} /> : <Eye width={17} height={17} />}
                </button>
              </div>
            </Field>
            <ErrorLine error={a.error} />
            <Button disabled={a.busy}>
              {a.busy ? 'Signing in…' : 'Sign in'}
              <ArrowRight width={17} height={17} />
            </Button>
          </ValidatedForm>
          <div className="support">
            <UserRound width={15} height={15} /> Need access? Contact your SafeRoute administrator.
          </div>
        </div>
      </section>
    </main>
  );
}
const screens = [
  ['Overview', LayoutDashboard],
  ['Incidents', ClipboardList],
  ['Fleet', Ambulance],
  ['Hospitals', Hospital],
  ['Analytics', BarChart3],
  ['Assistant', MessageSquare],
  ['Administration', Settings2],
];
function Overview({ board, map, siteName, open, newCase, go }) {
  const queue = board.queue.map((id) => board.incidents.find((i) => i.id === id)),
    active = board.incidents.filter((i) => i.active);
  const summaries = [
    [ListOrdered, 'Queued incidents', queue.length, 'Awaiting assignment', 'amber'],
    [Navigation, 'Active responses', active.length, 'Assigned or in transit', 'blue'],
    [
      Ambulance,
      'Available ambulances',
      board.units.filter((u) => u.available).length,
      'of ' + board.units.length + ' units',
      'teal',
    ],
    [
      BedDouble,
      'Available beds',
      board.hospitals.filter((h) => h.er).reduce((sum, h) => sum + h.beds, 0),
      'Across open ERs',
      'violet',
    ],
  ];
  return (
    <>
      <Header
        title="Dispatch overview"
        description="Incidents, response teams and hospital capacity in Lahore."
      >
        <Button onClick={() => newCase()}>
          <Plus width={17} height={17} />
          New incident
        </Button>
      </Header>
      <div className="stats">
        {summaries.map(([Icon, label, value, detail, tone]) => (
          <div className="stat" key={label}>
            <div className="spread">
              <span>{label}</span>
              <i className={'stat-icon ' + tone}>
                <Icon width={17} height={17} />
              </i>
            </div>
            <b>{value}</b>
            <small>{detail}</small>
          </div>
        ))}
      </div>
      <div className="overview-grid">
        <MapCard map={map} board={board} route={active[0]?.route?.dijkstra} onChoose={newCase} />
        <Card
          title="Fleet status"
          icon={Ambulance}
          action={
            <button className="link" onClick={() => go('Fleet')}>
              View fleet <ChevronRight width={13} height={13} />
            </button>
          }
        >
          <div className="fleet-items">
            {board.units.slice(0, 5).map((u) => (
              <div className="fleet-item" key={u.id}>
                <span className={'tile-icon ' + (u.available ? 'teal' : 'gray')}>
                  <Ambulance width={18} height={18} />
                </span>
                <div>
                  <strong>{u.id}</strong>
                  <small>{u.label}</small>
                </div>
                <Pill tone={u.available ? 'green' : 'gray'}>
                  {u.available
                    ? 'Available'
                    : active.some((i) => i.unitId === u.id)
                      ? 'Assigned'
                      : 'Off duty'}
                </Pill>
              </div>
            ))}
          </div>
        </Card>
      </div>
      <div className="overview-grid">
        <Card
          title="Incident queue"
          icon={ListOrdered}
          action={
            <button className="link" onClick={() => go('Incidents')}>
              View incidents <ChevronRight width={13} height={13} />
            </button>
          }
        >
          <CaseList items={queue.slice(0, 5)} siteName={siteName} open={open} compact />
        </Card>
        <Card title="Recent activity" icon={Activity}>
          <EventList events={board.events} />
        </Card>
      </div>
    </>
  );
}
function Workspace({ user, signOut }) {
  const control = ['Admin', 'Dispatcher'].includes(user.role),
    routes = control
      ? screens.filter(([name]) => name !== 'Administration' || user.role === 'Admin')
      : [
          [
            user.role === 'Driver' ? 'Driver console' : 'Hospital desk',
            user.role === 'Driver' ? Ambulance : Building2,
          ],
        ];
  const readPage = () => {
    const target = decodeURIComponent(location.hash.slice(1)).split('/');
    return { name: routes.some(([n]) => n === target[0]) ? target[0] : routes[0][0], id: target[1] };
  };
  const [page, setPage] = useState(readPage),
    [board, setBoard] = useState(null),
    [map, setMap] = useState(null),
    [failure, setFailure] = useState(''),
    [newNode, newIncident] = useState(null),
    [mobile, openMenu] = useState(false);
  const revision = useRef(null),
    alive = useRef(true),
    request = useRef(0);
  const go = (name, id) => {
    location.hash = encodeURIComponent(name) + (id ? '/' + encodeURIComponent(id) : '');
    openMenu(false);
  };
  useEffect(() => {
    const change = () => setPage(readPage());
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  const refresh = useCallback(async () => {
    const seq = ++request.current;
    try {
      const data = await api('/board');
      const m = revision.current === data.graphRevision ? null : await api('/map');
      if (!alive.current || seq !== request.current) return;
      if (m) {
        setMap(m);
        revision.current = data.graphRevision;
      }
      setBoard(data);
      setFailure('');
    } catch (e) {
      if (alive.current) setFailure(e.message);
    }
  }, []);
  useEffect(() => {
    alive.current = true;
    refresh();
    const timer = setInterval(() => {
      if (!document.hidden) refresh();
    }, 2500);
    const focus = () => refresh();
    window.addEventListener('focus', focus);
    return () => {
      alive.current = false;
      clearInterval(timer);
      window.removeEventListener('focus', focus);
    };
  }, [refresh]);
  const a = useAction(),
    siteName = (id) => map?.sites.find((s) => s.id === id)?.label || id || '—',
    open = (id) => go('Incidents', id);
  const siteNew = (node = 'incident') => newIncident(node);
  const common = { board, map, siteName, user, refresh };
  const selected = page.id && board?.incidents.find((i) => i.id === page.id);
  return (
    <div className="app">
      <button
        className={'shade ' + (mobile ? 'on' : '')}
        aria-label="Close navigation"
        onClick={() => openMenu(false)}
      />
      <aside className={'sidebar ' + (mobile ? 'visible' : '')}>
        <Brand />
        <div className="team-label">
          <i /> Response coordination
        </div>
        <div className="nav-title">WORKSPACE</div>
        <nav aria-label="Workspace">
          {routes.map(([n, Icon]) => (
            <button key={n} aria-current={page.name === n ? 'page' : undefined} onClick={() => go(n)}>
              <Icon width={18} height={18} />
              {n}
              {n === 'Incidents' && !!board?.queue.length && <small>{board.queue.length}</small>}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="avatar">{user.username.slice(0, 2).toUpperCase()}</div>
          <div>
            <strong>{user.username}</strong>
            <small>{user.role}</small>
          </div>
          <button
            className="icon"
            aria-label="Sign out"
            onClick={() =>
              a.run(async () => {
                await api('/auth/logout', {});
                signOut();
              })
            }
          >
            <LogOut width={17} height={17} />
          </button>
        </div>
      </aside>
      <main className="workspace">
        <div className="topbar">
          <div>
            <button className="icon mobile-menu" aria-label="Open navigation" onClick={() => openMenu(true)}>
              <Menu width={20} height={20} />
            </button>
            <span>Workspace</span>
            <ChevronRight width={13} height={13} />
            <b>{page.name}</b>
          </div>
          <div>
            <span className="data-tag">
              <i /> {map?.shapes ? 'Liberty Market · simulated dispatch' : 'Simulated data'}
            </span>
            <span className="clock">
              <Clock3 width={14} height={14} />
              {time(board?.now)} PKT
            </span>
          </div>
        </div>
        <div className="content">
          <ErrorLine error={failure || a.error} />
          {!board || !map ? (
            <div className="loading">
              <Activity /> Opening workspace…{' '}
              <button className="link" onClick={refresh}>
                Retry
              </button>
            </div>
          ) : page.name === 'Driver console' ? (
            <DriverDesk {...common} />
          ) : page.name === 'Hospital desk' ? (
            <HospitalDesk {...common} />
          ) : page.name === 'Overview' ? (
            <Overview {...common} open={open} newCase={siteNew} go={go} />
          ) : page.name === 'Incidents' && selected ? (
            <CaseDetail key={selected.id} {...common} item={selected} back={() => go('Incidents')} />
          ) : page.name === 'Incidents' ? (
            <Incidents {...common} open={open} newCase={siteNew} />
          ) : ['Fleet', 'Hospitals'].includes(page.name) ? (
            <ResourceLists key={page.name} {...common} kind={page.name} />
          ) : page.name === 'Analytics' ? (
            <Analytics siteName={siteName} />
          ) : page.name === 'Assistant' ? (
            <Assistant refresh={refresh} newCase={siteNew} />
          ) : (
            <Admin {...common} />
          )}
          {newNode && map && (
            <NewIncident
              board={board}
              map={map}
              node={newNode}
              close={() => newIncident(null)}
              done={async (id) => {
                newIncident(null);
                await refresh();
                open(id);
              }}
            />
          )}
        </div>
      </main>
    </div>
  );
}
function Root() {
  const [user, set] = useState(undefined),
    [error, setError] = useState('');
  function out() {
    history.replaceState(null, '', location.pathname);
    set(null);
  }
  useEffect(() => {
    fetch('/api/auth/me', { cache: 'no-store' })
      .then(async (r) => {
        if (!r.ok && r.status !== 401) throw new Error('Unable to check your session.');
        set(r.ok ? await r.json() : null);
      })
      .catch((e) => {
        setError(e.message);
        set(null);
      });
    window.addEventListener('session-ended', out);
    return () => window.removeEventListener('session-ended', out);
  }, []);
  if (user === undefined)
    return (
      <div className="boot">
        <Brand />
      </div>
    );
  return user ? (
    <Workspace key={user.username} user={user} signOut={out} />
  ) : (
    <>
      <ErrorLine error={error} />
      <Login
        signed={(v) => {
          setError('');
          set(v);
        }}
      />
    </>
  );
}
createRoot(document.getElementById('root')).render(<Root />);
