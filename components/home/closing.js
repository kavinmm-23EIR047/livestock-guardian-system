'use client';
import { useEffect, useRef, useState } from 'react';
import { Check, Heart, Thermometer } from 'lucide-react';
import { tr } from '@/lib/i18n';
import { LoginLink, StartLink } from './story';

const READINGS = [[62, 38.6], [64, 38.7], [61, 38.5], [66, 38.6], [63, 38.8]];
const POINTS = ['Temperature and heart rate for each animal', 'Alert when an animal leaves or goes missing', 'Your best producers at a glance'];

/** The same live view the app shows, fed with made-up readings. It runs only while it is on screen. */
function LiveDemo() {
  const box = useRef(null), canvas = useRef(null), trace = useRef(null), collar = useRef(null), gateway = useRef(null), cloud = useRef(null);
  const [n, setN] = useState(0);
  const [bpm, temp] = READINGS[n % READINGS.length];
  const scene = useRef(null);
  useEffect(() => {
    let gone = false, timer;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      watch.disconnect();
      import('../vital-scene').then(({ createVitalScene }) => {
        if (gone) return;
        scene.current = createVitalScene(canvas.current, { animal: { type: 'Cow', breed: 'Holstein Friesian' }, trace: trace.current, still, labels: { collar: collar.current, gateway: gateway.current, cloud: cloud.current } });
        scene.current.update({ bpm: READINGS[0][0], online: true, hot: false, heartBad: false });
        if (still) return;
        scene.current.packet();
        timer = setInterval(() => { if (!document.hidden) { scene.current.packet(); setN((v) => v + 1); } }, 4500);
      }).catch((e) => console.warn('The 3D view is not available:', e.message));
    }, { rootMargin: '250px' });
    watch.observe(box.current);
    return () => { gone = true; clearInterval(timer); watch.disconnect(); scene.current?.destroy(); scene.current = null; };
  }, []);
  useEffect(() => { scene.current?.update({ bpm, online: true, hot: false, heartBad: false }); }, [bpm]);

  const label = 'absolute left-0 top-0 whitespace-nowrap rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-navy';
  return (
    <div ref={box} className="overflow-hidden rounded-2xl bg-white shadow-[0_30px_70px_-20px_rgb(6_30_20/0.6)]">
      <div className="relative h-60 bg-gradient-to-b from-sky-pale to-white sm:h-80" aria-hidden="true">
        <canvas ref={canvas} className="absolute inset-0 block size-full" />
        <span ref={collar} className={label}>C-0042</span><span ref={gateway} className={label}>{tr('Gateway')}</span><span ref={cloud} className={label}>{tr('Demo farm')}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-line px-5 py-4 text-navy">
        <span className="ear-tag">C-0042</span>
        <span className="flex items-center gap-2 text-lg font-semibold tabular-nums"><Heart className="beat size-5 text-field" fill="currentColor" style={{ animationDuration: `${60 / bpm}s` }} aria-hidden="true" />{bpm} BPM</span>
        <span className="flex items-center gap-1.5 text-lg font-semibold tabular-nums"><Thermometer className="size-5 text-field" aria-hidden="true" />{temp.toFixed(1)} °C</span>
        <canvas ref={trace} className="h-9 min-w-32 flex-1" aria-hidden="true" />
        <span className="text-sm text-soft">{tr('Simulated')}</span>
      </div>
    </div>
  );
}

// Outlines traced from the 3D cow, with the hooves at 0,0.
const STANDING = 'M146.5 -72.8L145.0 -76.0L143.2 -77.8L139.5 -80.2L135.2 -84.8L132.2 -89.5L128.2 -93.5L128.0 -94.5L125.5 -96.8L122.5 -97.8L120.2 -97.2L119.8 -96.8L119.5 -95.0L117.2 -94.5L114.5 -93.0L112.0 -90.5L108.8 -86.0L107.0 -87.0L105.2 -86.5L103.8 -84.8L103.8 -83.8L104.2 -83.2L103.8 -82.8L94.8 -79.2L81.2 -76.0L75.8 -75.2L70.8 -75.2L64.8 -76.0L54.5 -76.0L47.0 -75.5L36.0 -76.8L27.5 -76.8L21.0 -75.2L16.0 -72.5L15.5 -72.8L15.5 -73.8L11.0 -73.5L9.2 -73.0L7.5 -72.0L4.5 -68.5L2.5 -64.0L1.8 -61.0L1.0 -54.2L0.8 -46.8L1.2 -32.5L0.0 -28.5L0.0 -24.0L1.0 -20.2L2.2 -19.0L3.0 -19.0L4.5 -21.0L5.2 -24.2L5.2 -28.8L4.8 -31.2L3.8 -33.0L3.2 -39.8L3.8 -49.8L5.2 -60.5L7.8 -65.8L10.0 -68.0L11.2 -68.2L11.5 -68.0L9.8 -65.2L8.5 -61.2L8.5 -55.0L10.2 -49.5L12.0 -46.5L14.2 -43.8L19.8 -32.0L20.0 -28.2L19.0 -24.2L20.5 -19.5L21.8 -10.8L21.8 -6.8L23.0 -3.5L23.2 0.0L31.8 0.0L29.0 -4.8L28.0 -5.5L28.2 -9.0L27.2 -12.0L26.8 -20.5L27.0 -23.2L27.8 -26.2L29.5 -28.5L31.2 -26.5L34.2 -24.5L34.5 -20.8L35.0 -19.8L36.2 -19.8L37.2 -23.5L40.0 -23.0L43.5 -23.0L46.0 -23.5L47.0 -19.8L48.2 -19.8L48.8 -20.8L49.0 -24.5L51.8 -26.2L54.0 -29.0L68.0 -29.0L91.0 -32.5L93.0 -30.5L95.0 -27.0L95.0 -21.8L96.0 -18.5L96.5 -14.2L96.2 -7.2L97.5 -3.5L97.8 0.0L106.2 0.0L103.5 -4.8L102.5 -5.5L102.8 -9.8L102.2 -11.2L102.2 -17.0L103.5 -21.2L103.0 -29.5L105.2 -36.0L113.2 -38.5L116.5 -40.8L119.5 -44.8L121.2 -49.8L130.0 -49.8L130.0 -57.5L124.2 -57.8L124.2 -58.5L122.0 -62.2L123.2 -65.8L123.8 -69.0L125.5 -70.2L128.2 -70.2L135.8 -67.2L141.5 -66.5L143.8 -67.2L145.5 -69.0Z';
const GRAZING = 'M147.0 -8.2L146.8 -11.5L145.2 -15.2L144.5 -19.5L144.5 -30.2L143.5 -33.0L144.0 -35.0L143.0 -38.2L141.2 -40.2L139.8 -41.0L139.0 -41.0L137.0 -39.8L133.8 -41.8L131.5 -43.8L128.2 -49.2L127.5 -52.5L126.5 -54.0L127.8 -55.8L127.2 -58.0L126.0 -59.2L125.0 -59.5L123.8 -58.8L116.2 -72.2L113.0 -75.2L108.5 -77.8L102.0 -79.5L95.2 -79.5L92.0 -79.0L82.2 -76.2L75.8 -75.2L70.8 -75.2L64.8 -76.0L54.5 -76.0L47.0 -75.5L36.0 -76.8L27.5 -76.8L21.0 -75.2L16.0 -72.5L15.5 -72.8L15.5 -73.8L11.0 -73.5L9.2 -73.0L7.5 -72.0L5.8 -70.2L3.2 -66.0L1.8 -61.0L1.0 -54.2L0.8 -39.5L1.2 -32.5L0.0 -28.5L0.0 -24.0L1.0 -20.2L2.2 -19.0L3.0 -19.0L4.5 -21.0L5.2 -24.2L5.2 -28.8L4.8 -31.2L3.8 -33.0L3.2 -39.8L3.8 -49.8L5.2 -60.5L7.8 -65.8L10.0 -68.0L11.2 -68.2L11.5 -68.0L9.8 -65.2L8.5 -61.2L8.5 -55.0L10.2 -49.5L12.0 -46.5L14.2 -43.8L19.8 -32.0L20.0 -28.2L19.0 -24.2L20.5 -19.5L21.8 -10.8L21.8 -6.8L23.0 -3.5L23.2 0.0L31.8 0.0L29.0 -4.8L28.0 -5.5L28.2 -9.0L27.2 -12.0L26.8 -20.5L27.0 -23.2L27.8 -26.2L29.5 -28.5L31.2 -26.5L34.2 -24.5L34.5 -20.8L35.0 -19.8L36.2 -19.8L37.2 -23.5L40.0 -23.0L43.5 -23.0L46.0 -23.5L47.0 -19.8L48.2 -19.8L48.8 -20.8L49.0 -24.5L51.8 -26.2L54.0 -29.0L68.0 -29.0L91.0 -32.5L93.0 -30.5L95.0 -27.0L95.0 -21.8L96.0 -18.5L96.5 -14.2L96.2 -7.2L97.5 -3.5L97.8 0.0L106.2 0.0L103.5 -4.8L102.5 -5.5L102.8 -9.8L102.2 -11.2L102.2 -17.0L103.5 -21.2L103.0 -29.0L104.8 -33.8L110.2 -33.0L117.5 -27.8L129.5 -15.2L133.5 -8.8L138.2 -4.0L141.5 -3.0L143.8 -3.5L146.2 -5.2Z';
const HERD = [[170, 92, 0.52, STANDING, 1], [405, 84, 0.6, GRAZING, 1], [1010, 137, 0.5, GRAZING, 1], [1190, 133, 0.62, STANDING, -1], [1330, 115, 0.42, GRAZING, -1]];

function Horizon() {
  return (
    <svg viewBox="0 0 1440 170" preserveAspectRatio="xMinYMax slice" className="relative block h-32 w-full md:h-44" aria-hidden="true">
      <path d="M0 78C200 20 420 40 640 82S1120 110 1440 34V170H0Z" fill="#14573a" />
      <g fill="#0b1f3a">
        <path d="M0 120C240 70 480 70 720 110S1200 150 1440 90V170H0Z" />
        {HERD.map(([x, y, size, shape, way]) => <path key={x} d={shape} transform={`translate(${x} ${y + 2}) scale(${size * way} ${size})`} />)}
      </g>
      {HERD.map(([x, y, size, shape, way], i) => {
        const cx = x + way * size * (shape === STANDING ? 124 : 118), cy = y - size * (shape === STANDING ? 66 : 47);
        return (
          <g key={x} fill="#f7c52b">
            <circle cx={cx} cy={cy} r="2.6" />
            <circle cx={cx} cy={cy} r="5" className="signal" style={{ transformBox: 'fill-box', transformOrigin: 'center', animationDuration: '3.2s', animationDelay: `${i * 0.65}s`, animationIterationCount: 'infinite' }} />
          </g>
        );
      })}
    </svg>
  );
}

/** Last call before the footer. The hill at the bottom runs into the footer colour. */
export function Closing() {
  return (
    <section className="overflow-hidden bg-gradient-to-b from-field-dark to-field">
      <div className="mx-auto grid w-full max-w-[1200px] items-center gap-12 px-5 pb-12 pt-20 md:px-8 md:pt-28 lg:grid-cols-[1fr_1.2fr] lg:gap-16">
        <div>
          <h2 className="text-[clamp(2rem,4vw,3rem)] leading-[1.12] tracking-[-0.02em] text-white!">{tr('Walk through a demo farm first')}</h2>
          <p className="mt-5 max-w-[48ch] text-lg leading-relaxed text-white">{tr('Create an account and choose Open demo farm. You can look around before you connect anything.')}</p>
          <ul className="mt-7 grid gap-3">
            {POINTS.map((p) => <li key={p} className="flex gap-3 text-base leading-snug text-white"><Check className="mt-px size-5 shrink-0 text-tag" strokeWidth={2.75} aria-hidden="true" />{tr(p)}</li>)}
          </ul>
          <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-4">
            <StartLink className="btn h-13 border-tag bg-tag px-7 text-base hover:bg-white!" />
            <LoginLink className="font-semibold text-white underline-offset-4 hover:underline" />
          </div>
        </div>
        <LiveDemo />
      </div>
      <Horizon />
    </section>
  );
}
