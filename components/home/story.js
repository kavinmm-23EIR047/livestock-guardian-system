'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSession } from '@/components/providers';
import { tr } from '@/lib/i18n';

/** Where a visitor goes next: new visitors sign up, people already logged in go to their farm. */
export function StartLink({ className = 'btn btn-go' }) {
  const { user } = useSession();
  return user ? <Link href="/dashboard" className={className}>{tr('Open dashboard')}</Link> : <Link href="/register" className={className}>{tr('Create farm account')}</Link>;
}
export function LoginLink({ className }) {
  const { user } = useSession();
  return user ? null : <Link href="/login" className={className}>{tr('Log in')}</Link>;
}

const SCENES = [
  {
    time: '5:40 pm', title: 'C-0042 wears a small sensor collar',
    text: 'It reads body temperature, heart rate and GPS position, and checks its own battery. The number on the yellow ear tag is the same number you see in the app.',
  },
  {
    time: '5:41 pm', title: 'Readings travel by radio, not mobile data',
    text: 'Collars need no SIM card. They send to one gateway on the farm over LoRa radio, and only the gateway needs Wi-Fi. If the internet drops, it holds up to 600 readings and sends them later.',
  },
  {
    time: '2:14 am', title: 'A fever shows up while everyone is asleep',
    text: 'Two readings in a row above 40 °C raise an alert, so one bad reading does not wake you. It appears in the app, and can also go out by email, SMS or WhatsApp once you set those up.',
  },
  {
    time: '6:30 am', title: 'One animal walks out of the gate',
    text: 'Draw your boundary on the map once. When an animal crosses it you get an alert, and its track on the map shows which way it went.',
  },
  {
    title: 'Every farm has its own database',
    text: 'Your records are stored in a Firebase project that belongs to you. No other customer can open your farm in the app, and neither can the platform administrator.',
  },
];

function Reading({ refFn, tag, children, alarm }) {
  return (
    <div ref={refFn} className="absolute left-0 top-0 whitespace-nowrap rounded-lg bg-white px-3 py-2.5 text-navy shadow-[0_8px_24px_rgb(11_31_58/0.28)]" style={{ visibility: 'hidden' }}>
      <div className="flex items-center gap-3">
        {tag && <span className="ear-tag">{tag}</span>}
        <span className={alarm ? 'font-semibold text-danger' : 'font-medium'}>{children}</span>
      </div>
    </div>
  );
}

export function Story() {
  const canvas = useRef(null);
  const panels = useRef([]);
  const labels = useRef({});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let stop;
    let gone = false;
    // Progress is read from where the text really is, so the farm and the words cannot drift apart.
    const getProgress = () => {
      if (window.scrollY < 2) return 0;
      const line = window.innerHeight * (window.innerWidth < 900 ? 0.74 : 0.5);
      const middles = panels.current.map((el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; });
      const next = middles.findIndex((m) => m > line);
      if (next === -1) return middles.length - 1;
      if (next === 0) return 0;
      return next - 1 + (line - middles[next - 1]) / (middles[next] - middles[next - 1]);
    };
    import('./scene').then(({ createFarmScene }) => {
      if (gone) return;
      stop = createFarmScene(canvas.current, { getProgress, labels: labels.current, still: window.matchMedia('(prefers-reduced-motion: reduce)').matches });
      setReady(true);
    }).catch((e) => console.warn('3D farm not available:', e.message)); // the story still reads without WebGL
    return () => { gone = true; stop?.(); };
  }, []);

  const label = (name) => (el) => { labels.current[name] = el; };
  return (
    <section id="how-it-works" className="relative bg-gradient-to-b from-[#6fb3dc] to-[#dceff5]">
      <div className="sticky top-0 h-svh overflow-hidden" aria-hidden="true">
        <canvas ref={canvas} className="block size-full transition-opacity duration-700" style={{ opacity: ready ? 1 : 0 }} />
        <Reading refFn={label('reading')} tag="C-0042">38.6 °C, 62 BPM</Reading>
        <Reading refFn={label('mast')}>{tr('Gateway online')}</Reading>
        <Reading refFn={label('fever')} tag="C-0042" alarm>40.4 °C, {tr('above limit')}</Reading>
        <Reading refFn={label('stray')} tag="C-0017" alarm>{tr('Outside boundary')}</Reading>
      </div>
      <div className="relative mx-auto -mt-[100svh] max-w-[1200px] px-5 md:px-8">
        <div className="flex min-h-svh flex-col pt-28 min-[900px]:justify-center min-[900px]:pt-16">
          <div ref={(el) => { panels.current[0] = el; }} className="max-w-[540px]">
            <h1 className="max-w-[8.2em] text-[clamp(2.4rem,5vw,4.1rem)] leading-[1.06] tracking-[-0.03em]">{tr('Know how every animal is doing, day and night')}</h1>
            <p className="mt-5 max-w-[40ch] text-lg leading-relaxed text-navy md:text-xl">{tr('Livestock Guardian watches the health and position of your cattle, warns you when something is wrong, and keeps all your farm records in one place.')}</p>
            <div className="mt-7 flex flex-wrap gap-3"><StartLink className="btn btn-go h-12 px-6 text-base" /><LoginLink className="btn h-12 px-6 text-base" /></div>
          </div>
        </div>
        {SCENES.map((s, i) => (
          <div key={s.title} className="flex min-h-[150svh] items-center">
            <div ref={(el) => { panels.current[i + 1] = el; }} className="w-full max-w-[440px] rounded-xl bg-white p-6 min-[900px]:p-8">
              {s.time && <p className="ear-tag mb-4 text-lg">{tr(s.time)}</p>}
              <h2 className="text-[clamp(1.6rem,3vw,2.25rem)] leading-tight">{tr(s.title)}</h2>
              <p className="mt-3 text-base leading-relaxed min-[900px]:text-lg">{tr(s.text)}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
