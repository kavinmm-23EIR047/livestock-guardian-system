'use client';
// Live view of one animal. Everything that moves here follows readings the collar really sent.
import { useEffect, useRef, useState } from 'react';
import { Heart } from 'lucide-react';
import { ago } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { useSession } from './providers';
import { Badge, Battery, EarTag, cx } from './ui';

/** Readings outside the farm's limits. */
export function checkReading(reading, t) {
  const last = reading || {};
  const off = (v, low, high) => v !== undefined && (v > high || v < low);
  return { temp: off(last.bodyTemp, t.bodyTempLow, t.bodyTempHigh), hot: last.bodyTemp > t.bodyTempHigh, heart: off(last.heartRate, t.heartRateLow, t.heartRateHigh) };
}

/** A heart that beats at this animal's own last heart rate. It stands still when the device is offline. */
export function Pulse({ bpm, online, bad, className = 'size-4' }) {
  const on = online && bpm > 0;
  return <Heart aria-hidden="true" fill="currentColor" className={cx('shrink-0', on && 'beat', on ? (bad ? 'text-danger' : 'text-field') : 'text-[#b8c5d4]', className)} style={on ? { animationDuration: `${60 / bpm}s` } : undefined} />;
}

export function LiveAnimal({ animal, limits, link = true }) {
  const { user, showcase } = useSession();
  const canvas = useRef(null), trace = useRef(null), scene = useRef(null), shown = useRef(animal.sensor.lastSeenAt);
  const collar = useRef(null), gateway = useRef(null), cloud = useRef(null);
  const [fresh, setFresh] = useState(false);
  const { online, lastSeenAt } = animal.sensor;
  const last = animal.sensor.last || {};
  const bad = checkReading(last, limits);
  const state = { bpm: last.heartRate || 0, heartBad: bad.heart, hot: bad.hot, online: Boolean(online) };
  const now = useRef(state);
  now.current = state;

  useEffect(() => {
    let gone = false;
    import('./vital-scene').then(({ createVitalScene }) => {
      if (gone) return;
      scene.current = createVitalScene(canvas.current, {
        animal: { type: animal.type, breed: animal.breed },
        trace: trace.current, labels: { collar: collar.current, gateway: gateway.current, cloud: cloud.current },
        still: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      });
      scene.current.update(now.current);
    }).catch((e) => console.warn('The 3D view is not available:', e.message)); // the numbers below still work
    return () => { gone = true; scene.current?.destroy(); scene.current = null; };
  }, [animal.type, animal.breed]);
  useEffect(() => { scene.current?.update(now.current); }, [state.bpm, state.heartBad, state.hot, state.online]);

  // A newer reading than the one on screen has arrived: send it along the path.
  useEffect(() => {
    if (!lastSeenAt || lastSeenAt <= (shown.current || 0)) return undefined;
    shown.current = lastSeenAt;
    scene.current?.packet();
    setFresh(true);
    const t = setTimeout(() => setFresh(false), 3500);
    return () => clearTimeout(t);
  }, [lastSeenAt]);

  const tag = 'absolute left-0 top-0 whitespace-nowrap rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-medium text-navy';
  const note = !online ? 'The device is offline, so the animation is stopped.' : !last.heartRate ? 'No heart rate in the last reading. Check that the sensor touches the skin.' : 'The heart beats at the last heart rate the collar sent. This is not an ECG.';
  return (
    <section aria-label={tr('Live view')} className="panel mb-5 grid overflow-hidden lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="relative h-64 bg-gradient-to-b from-sky-pale to-white sm:h-[340px] lg:h-auto lg:min-h-[360px]" aria-hidden="true">
        <canvas ref={canvas} className="absolute inset-0 block size-full" />
        <span ref={collar} className={tag}>{animal.tag}</span>
        <span ref={gateway} className={tag}>{tr('Gateway')}</span>
        <span ref={cloud} className={tag}>{user?.tenant?.mode === 'cloud' ? tr('Farm cloud') : tr('Demo farm')}</span>
      </div>
      <div className="flex flex-col p-5 max-lg:border-t max-lg:border-line lg:border-l lg:border-line">
        <div className="flex flex-wrap items-center gap-2">
          <EarTag id={link ? animal.id : undefined}>{animal.tag}</EarTag>
          <span className="font-medium">{animal.name}</span>
          <span className="ml-auto flex gap-1.5"><Badge>{online ? 'Online' : 'Offline'}</Badge>{last.sim && !showcase && <Badge>Simulated</Badge>}</span>
        </div>
        <div className="mt-5 flex items-center gap-3">
          <Pulse bpm={last.heartRate} online={online} bad={bad.heart} className="size-8" />
          <p className={cx('font-cond text-4xl font-semibold leading-none', !online ? 'text-soft' : bad.heart ? 'text-danger' : 'text-navy')}>{last.heartRate ?? '-'} <span className="text-base font-medium text-soft">BPM</span></p>
        </div>
        <canvas ref={trace} aria-hidden="true" className="mt-3 h-14 w-full" />
        <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-line pt-3">
          <div><dt className="text-[13px] text-soft">{tr('Body temperature')}</dt><dd className={cx('font-cond text-xl font-semibold', bad.temp ? 'text-danger' : 'text-navy')}>{last.bodyTemp !== undefined ? `${last.bodyTemp} °C` : tr('No data')}</dd></div>
          <div><dt className="text-[13px] text-soft">{tr('Battery')}</dt><dd className="mt-1"><Battery value={last.battery} /></dd></div>
        </dl>
        <p className={cx('mt-3 flex items-center gap-2 font-medium transition-colors', fresh ? 'text-field-dark' : 'text-soft')}>
          <span className={cx('size-2 rounded-full', !online ? 'bg-danger' : fresh ? 'bg-field' : 'bg-[#b8c5d4]')} />
          {fresh ? tr('New reading received') : `${tr('Last contact')}: ${ago(lastSeenAt)}`}
        </p>
        <p className="mt-2 text-[13px] text-soft">{tr(note)}</p>
      </div>
    </section>
  );
}
