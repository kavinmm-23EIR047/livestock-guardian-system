'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity, Beef, Bell, Building2, ChartColumn, ChevronDown, LayoutDashboard, LogOut, MapPinned, Menu, Milk, PanelLeft, RadioTower, Settings, Stethoscope, Syringe, UserCog, Users, Warehouse, Wheat, X,
} from 'lucide-react';
import { useSession } from '@/components/providers';
import { useLive } from '@/components/live';
import { useApi, useLookups } from '@/lib/api';
import { ErrorNote, Spinner, cx } from '@/components/ui';
import { PasswordForm } from '@/components/password-form';
import { LanguagePicker } from '@/components/language';
import { tr } from '@/lib/i18n';

// [path, label, icon, permission module, sub-pages]
const NAV = [
  ['/dashboard', 'Dashboard', LayoutDashboard, 'dashboard'],
  ['/cattle', 'Cattle management', Beef, 'cattle'],
  ['/monitoring', 'Live health monitoring', Activity, 'monitoring'],
  ['/gps', 'GPS tracking', MapPinned, 'gps'],
  ['/devices', 'IoT device management', RadioTower, 'devices'],
  ['/alerts', 'Alerts and notifications', Bell, 'alerts'],
  ['/veterinary', 'Veterinary management', Stethoscope, 'vet', [['records', 'Treatment records'], ['appointments', 'Appointments'], ['doctors', 'Doctors']]],
  ['/vaccination', 'Vaccination management', Syringe, 'vaccination'],
  ['/milk', 'Milk production', Milk, 'milk', [['overview', 'Overview'], ['records', 'Milk records'], ['sales', 'Milk sales']]],
  ['/inventory', 'Feed and inventory', Wheat, 'inventory', [['stock', 'Stock items'], ['movements', 'Stock in and out'], ['suppliers', 'Suppliers']]],
  ['/employees', 'Employee management', Users, 'tasks', [['staff', 'Employees', 'employees'], ['attendance', 'Attendance', 'employees'], ['tasks', 'Tasks'], ['work', 'Daily work']]],
  ['/farms', 'Farm and shed management', Warehouse, 'farms', [['farms', 'Farms'], ['sheds', 'Sheds'], ['groups', 'Cattle groups']]],
  ['/reports', 'Reports and analytics', ChartColumn, 'reports'],
  ['/users', 'User management', UserCog, 'users'],
  ['/platform', 'Customers', Building2, 'platform'],
  ['/settings', 'System settings', Settings, null],
];

const RAIL_KEY = 'lgs-menu-open';

/** Name of an icon, shown beside the slim menu on hover or keyboard focus. Fixed, so the scrolling menu does not cut it off. */
function Tip({ label, off, children }) {
  const [at, setAt] = useState(null);
  if (off) return children;
  const show = (e) => { const r = e.currentTarget.getBoundingClientRect(); setAt({ left: r.right + 14, top: r.top + r.height / 2 }); };
  return (
    <div onMouseEnter={show} onMouseLeave={() => setAt(null)} onFocus={show} onBlur={() => setAt(null)} onClick={() => setAt(null)}>
      {children}
      {at && <span aria-hidden="true" style={at} className="pointer-events-none fixed z-[1400] -translate-y-1/2 whitespace-nowrap rounded-lg bg-navy px-3 py-1.5 font-medium text-white shadow-lg">{label}</span>}
    </div>
  );
}

function Nav({ onGo, slim }) {
  const path = usePathname();
  const { can, user } = useSession();
  const [open, setOpen] = useState('');
  const { data } = useApi('/c/alerts', { params: { f_status: 'Open', limit: 1 }, cols: ['alerts'], enabled: can('alerts') && user.tenant?.mode !== 'none' });
  return (
    <nav aria-label={tr('Main')} className="grid gap-1 px-3">
      {NAV.filter(([, , , module]) => !module || can(module)).map(([href, label, Icon, , subs]) => {
        const here = path.startsWith(href);
        const expanded = !slim && subs && (open ? open === href : here);
        const count = href === '/alerts' && data?.total > 0 ? data.total : 0;
        return (
          <Tip key={href} label={tr(label)} off={!slim}>
            <div className={cx('flex items-center rounded-xl', here ? 'bg-navy-2 text-white' : 'text-navy-3 hover:bg-navy-2/60 hover:text-white')}>
              <Link href={href} onClick={onGo} aria-current={here ? 'page' : undefined} className={cx('relative flex min-h-10 flex-1 items-center gap-3 font-medium', slim ? 'justify-center' : 'px-3 py-2')}>
                <Icon className={cx('size-5 shrink-0', here && 'text-tag')} strokeWidth={1.8} />
                <span className={slim ? 'sr-only' : ''}>{tr(label)}</span>
                {count > 0 && <span className={cx('rounded-full bg-danger font-semibold text-white', slim ? 'absolute right-0.5 top-0.5 min-w-4 px-1 text-center text-[10px] leading-4' : 'ml-auto px-2 text-xs leading-5')}>{slim && count > 99 ? '99+' : count}</span>}
              </Link>
              {subs && !slim && <button aria-label={tr(label)} aria-expanded={Boolean(expanded)} className="p-2.5" onClick={() => setOpen(expanded ? 'none' : href)}><ChevronDown className={cx('size-4 transition-transform', expanded && 'rotate-180')} /></button>}
            </div>
            {expanded && (
              <div className="my-1 ml-[22px] grid border-l border-navy-2 pl-4">
                {subs.filter(([, , m]) => !m || can(m)).map(([tab, name]) => <Link key={tab} href={`${href}?tab=${tab}`} onClick={onGo} className="rounded-lg px-2 py-1.5 text-navy-3 hover:text-white">{tr(name)}</Link>)}
              </div>
            )}
          </Tip>
        );
      })}
    </nav>
  );
}

function FarmPicker() {
  const { farm, setFarm } = useSession();
  const { lookups } = useLookups();
  const farms = lookups.farms;
  useEffect(() => { if (farms && farm && !farms.some((f) => f.id === farm)) setFarm(''); }, [farms, farm, setFarm]);
  if (!farms?.length) return null;
  return (
    <select aria-label={tr('Farm shown')} className="input w-auto min-w-0 max-w-52 shrink" value={farm} onChange={(e) => setFarm(e.target.value)}>
      <option value="">{tr('All farms')}</option>
      {farms.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
    </select>
  );
}

export default function AppLayout({ children }) {
  const { user, loading, error, logout, demo, can } = useSession();
  const router = useRouter();
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  const [wide, setWide] = useState(false); // menu with names, or only icons
  useEffect(() => setWide(localStorage.getItem(RAIL_KEY) === '1'), []);
  const toggleWide = () => { localStorage.setItem(RAIL_KEY, wide ? '0' : '1'); setWide(!wide); };
  const mode = user?.tenant?.mode;
  const ready = Boolean(user) && !user.mustChangePassword;
  const hasStore = ready && Boolean(mode) && mode !== 'none';
  const [connected, updates] = useLive(hasStore);

  let redirect = null;
  if (!loading && !error && !user) redirect = '/login';
  else if (ready && user.role === 'superadmin' && !['/platform', '/settings'].some((p) => path.startsWith(p))) redirect = '/platform';
  else if (ready && mode === 'none' && can('cloud') && path !== '/connect') redirect = '/connect';
  useEffect(() => { if (redirect) router.replace(redirect); }, [redirect, router]);

  if (error) return <div className="mx-auto max-w-lg p-10"><ErrorNote error={error} onRetry={() => window.location.reload()} /></div>;
  if (loading || redirect || !user) return <Spinner label={tr('Opening your farm')} />;
  if (user.mustChangePassword) {
    return (
      <main className="mx-auto max-w-md p-6 pt-16">
        <h1 className="mb-1 text-3xl">{tr('Choose your own password')}</h1>
        <p className="mb-5 text-soft">{tr('You logged in with a temporary password. Set a new one to continue.')}</p>
        <div className="panel p-5"><PasswordForm /></div>
      </main>
    );
  }
  if (mode === 'none' && !can('cloud')) {
    return (
      <main className="mx-auto max-w-lg p-6 pt-20">
        <h1 className="text-3xl">{tr('The farm cloud is not connected yet')}</h1>
        <p className="my-3 text-soft">{tr('The farm owner needs to log in and connect a Firebase project. After that your screens will open here.')}</p>
        <button className="btn" onClick={logout}>{tr('Log out')}</button>
      </main>
    );
  }

  const page = NAV.find(([href]) => path.startsWith(href));
  const initials = (user.name || '?').trim().split(/\s+/).slice(0, 2).map((w) => [...w][0]).join('').toUpperCase();
  const side = (slim, phone) => (
    <>
      <div className={cx('flex items-center gap-3 pb-4 pt-5', slim ? 'justify-center' : 'px-5')}>
        <span className="ear-tag" aria-hidden="true">LG</span>
        {!slim && (
          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold leading-tight text-white">{tr('Livestock Guardian')}</p>
            <p className="truncate text-[13px] text-navy-3">{user.tenant?.name || tr('Platform administration')}</p>
          </div>
        )}
        {phone && <button className="text-navy-3" aria-label={tr('Close menu')} onClick={() => setMenu(false)}><X /></button>}
      </div>
      <div className="flex-1 overflow-y-auto [scrollbar-width:none]">{(hasStore || !user.tenant) && <Nav slim={slim} onGo={() => setMenu(false)} />}</div>
      <div className={cx('mt-2 flex items-center gap-2 border-t border-navy-2 px-3 py-3', slim && 'flex-col')}>
        <Tip label={`${user.name}, ${tr(user.roleName)}`} off={!slim}><span className="flex size-9 items-center justify-center rounded-full bg-navy-2 text-[13px] font-semibold text-white" aria-hidden="true">{initials}</span></Tip>
        <div className={slim ? 'sr-only' : 'min-w-0 flex-1'}>
          <p className="truncate font-medium text-white">{user.name}</p>
          <p className="truncate text-[13px] text-navy-3">{tr(user.roleName)}</p>
        </div>
        <Tip label={tr('Log out')} off={!slim}><button aria-label={tr('Log out')} title={slim ? undefined : tr('Log out')} className="flex size-9 items-center justify-center rounded-full text-navy-3 hover:bg-navy-2 hover:text-white" onClick={logout}><LogOut className="size-5" strokeWidth={1.8} /></button></Tip>
      </div>
    </>
  );

  return (
    <div className={wide ? 'lg:pl-[276px]' : 'lg:pl-[88px]'}>
      <aside className={cx('fixed inset-y-3 left-3 z-40 hidden flex-col overflow-hidden rounded-2xl bg-navy lg:flex no-print', wide ? 'w-[260px]' : 'w-[68px]')}>{side(!wide)}</aside>
      {menu && (
        <div className="fixed inset-0 z-[1500] lg:hidden">
          <button aria-label={tr('Close menu')} className="absolute inset-0 bg-navy/50" onClick={() => setMenu(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-[288px] flex-col rounded-r-2xl bg-navy">{side(false, true)}</aside>
        </div>
      )}
      <header className="sticky top-0 z-30 flex min-h-16 items-center gap-2 bg-mist px-4 py-2 md:px-6 no-print">
        <button className="icon-btn shrink-0 lg:hidden" aria-label={tr('Open menu')} onClick={() => setMenu(true)}><Menu /></button>
        <button className="icon-btn -ml-2 hidden shrink-0 hover:!bg-white lg:inline-flex" aria-label={wide ? tr('Close menu') : tr('Open menu')} aria-expanded={wide} onClick={toggleWide}><PanelLeft className="size-5" strokeWidth={1.8} /></button>
        <p className="hidden min-w-0 items-center gap-2 rounded-full border border-line bg-white px-3.5 py-1.5 text-[13px] text-soft md:flex">
          <span className="max-w-40 truncate">{user.tenant?.name || tr('Platform administration')}</span>
          {page && <><span aria-hidden="true">/</span><Link href={page[0]} className="truncate font-medium text-navy">{tr(page[1])}</Link></>}
        </p>
        <div className="ml-auto flex min-w-0 items-center gap-2 text-soft">
          {hasStore && <FarmPicker />}
          <LanguagePicker className="shrink-0" />
          {hasStore && <span title={connected ? tr('Live updates on') : tr('Reconnecting')} className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap px-1 text-[13px]"><span className={cx('relative size-2 shrink-0 rounded-full', connected ? 'bg-field' : 'bg-danger')}>{connected && updates > 0 && <span key={updates} className="signal absolute inset-0 rounded-full bg-field" />}</span><span className="sr-only xl:not-sr-only">{connected ? tr('Live updates on') : tr('Reconnecting')}</span></span>}
          {mode === 'cloud' && <span className="hidden whitespace-nowrap border-l border-line pl-3 text-[13px] 2xl:inline">{tr('Cloud:')}{' '}{user.tenant.projectId}</span>}
        </div>
      </header>
      {demo && !user.showcase && (
        <div className="mx-4 mb-1 mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-2xl bg-tag px-5 py-2.5 text-navy md:mx-6">
          <p><strong className="font-semibold">{tr('Demo farm.')}</strong>{' '}{tr('Every animal, reading and record here is simulated, and changes are not kept.')}</p>
          {can('cloud') && <Link className="font-medium underline underline-offset-2" href="/connect">{tr('Connect your Firebase to start for real')}</Link>}
        </div>
      )}
      <main className="mx-auto max-w-[1600px] px-4 pb-8 pt-3 md:px-6">{children}</main>
    </div>
  );
}
