'use client';
import Link from 'next/link';
import { ArrowRight, Download, TriangleAlert } from 'lucide-react';
import { LanguagePicker } from '@/components/language';
import { cx, useAction } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { CHOICE, CONFIG, DEVICES, FLOW, LIMITS, LINKS, PARTS, PROBLEMS, SAFETY, SERIAL, STEPS, wiringLayout, wiringRows } from '@/shared/hardware';

export function HardwarePdfButton({ className = 'btn btn-go' }) {
  const [run, busy] = useAction();
  const download = () => run(async () => (await import('@/lib/hardware-pdf')).buildHardwarePdf().save('livestock-guardian-hardware-guide.pdf'));
  return <button className={className} disabled={busy} onClick={download}><Download className="size-4" aria-hidden="true" />{busy ? tr('Working') : tr('Download hardware guide (PDF)')}</button>;
}

const WIRE = { power: 'var(--color-danger)', ground: 'var(--color-navy)', signal: 'var(--color-field)' };

function Wiring({ device }) {
  const g = wiringLayout(device);
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={`Wiring diagram: ${device.name}`}>
      <svg viewBox={`-2 -2 ${g.width + 4} ${g.height + 4}`} style={{ width: g.width, minWidth: g.width }} role="img" aria-label={`${device.name} wiring. The same connections are listed in the table below.`} fontSize="13">
        <rect {...{ x: g.chip.x, y: 0, width: g.chip.w, height: g.chip.h }} rx="10" fill="var(--color-navy)" />
        <text x={g.chip.x + g.chip.w / 2} y="17" textAnchor="middle" fill="#fff" fontWeight="700">ESP32</text>
        {g.boxes.map((b) => (
          <g key={b.name}>
            <rect x={b.x} y={b.y} width={b.w} height={b.h} rx="8" fill="var(--color-mist)" stroke="var(--color-line)" />
            <text x={b.x + 10} y={b.y + 17} fill="var(--color-navy)" fontWeight="650">{b.name}</text>
            <text x={b.x + 10} y={b.y + b.h - 7} fill="var(--color-soft)" fontSize="11.5">{b.note}</text>
          </g>
        ))}
        {g.wires.map((l) => {
          const left = l.side === 'left';
          return (
            <g key={`${l.side}${l.y}`}>
              <line x1={l.x1} x2={l.x2} y1={l.y} y2={l.y} stroke={WIRE[l.kind]} strokeWidth="2.5" />
              <circle cx={l.x1} cy={l.y} r="3.5" fill={WIRE[l.kind]} /><circle cx={l.x2} cy={l.y} r="3.5" fill={WIRE[l.kind]} />
              <text x={left ? l.x1 - 9 : l.x2 + 9} y={l.y + 4.5} textAnchor={left ? 'end' : 'start'} fill="var(--color-ink)">{l.pin}</text>
              <text x={left ? l.x2 + 8 : l.x1 - 8} y={l.y + 4.5} textAnchor={left ? 'start' : 'end'} fill="#fff">{l.to}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function Rows({ head, rows }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={head.join(', ')}>
      <table className="w-full min-w-[560px] text-left text-[15px]">
        <thead><tr className="border-b-2 border-navy text-navy">{head.map((h) => <th key={h} className="py-3 pr-6 font-semibold">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.join()} className="border-b border-line align-top">
              {r.map((c, i) => <td key={i} className={cx('py-3 pr-6', i === 0 && 'font-medium text-navy')}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const CONTENTS = [['connects', 'How it connects'], ['parts', 'Parts'], ['collar', 'Collar wiring'], ['gateway', 'Gateway wiring'], ['software', 'Software to hardware'], ['setup', 'Step by step'], ['config', 'Settings'], ['check', 'Check'], ['faults', 'Fault finding']];

function Section({ id, title, intro, children }) {
  return (
    <section id={id} className="scroll-mt-20 border-t border-line py-12 md:py-16">
      <h2 className="text-[clamp(1.6rem,3vw,2.25rem)] leading-tight">{title}</h2>
      {intro && <p className="mt-3 max-w-[68ch] text-lg leading-relaxed text-soft">{intro}</p>}
      <div className="mt-8">{children}</div>
    </section>
  );
}

/** Public page. It stays in English like the other technical guides. */
export default function HardwareGuide() {
  return (
    <div className="site min-h-screen bg-white">
      <header className="sticky top-0 z-40 border-b border-line bg-white">
        <div className="mx-auto flex h-16 max-w-[1080px] items-center justify-between gap-4 px-5 md:px-8">
          <Link href="/" className="whitespace-nowrap text-lg font-bold text-navy">Livestock Guardian</Link>
          <LanguagePicker />
        </div>
      </header>
      <main className="mx-auto max-w-[1080px] px-5 pb-20 md:px-8" lang="en">
        <div className="py-12 md:py-16">
          <h1 className="text-[clamp(2.1rem,5vw,3.25rem)] leading-[1.1]">Hardware connection guide</h1>
          <p className="mt-5 max-w-[62ch] text-lg leading-relaxed text-soft">Parts, wiring, setup and fault finding for the cattle collar and the farm gateway. Download the PDF to keep it beside you while you build.</p>
          <div className="mt-7"><HardwarePdfButton className="btn btn-go h-12 px-6 text-base" /></div>
          <nav aria-label="On this page" className="mt-9 flex flex-wrap gap-x-6 gap-y-2">
            {CONTENTS.map(([id, label]) => <a key={id} href={`#${id}`} className="link">{label}</a>)}
          </nav>
        </div>

        <Section id="connects" title="How it connects">
          <ol className="grid gap-3 md:grid-cols-5">
            {FLOW.map(([name, text, link]) => (
              <li key={name} className="flex flex-col rounded-xl bg-mist p-4">
                <strong className="text-base text-navy">{name}</strong>
                <span className="mt-1 text-soft">{text}</span>
                {link && <span className="mt-auto flex items-center gap-1.5 pt-3 font-semibold text-field">{link}<ArrowRight className="size-4 rotate-90 md:rotate-0" aria-hidden="true" /></span>}
              </li>
            ))}
          </ol>
        </Section>

        <Section id="parts" title="Parts you need">
          <Rows head={['Part', 'How many', 'What it does']} rows={PARTS} />
          <div className="mt-10 rounded-2xl bg-warn-pale p-6">
            <h3 className="flex items-center gap-2 text-xl"><TriangleAlert className="size-5 text-warn" aria-hidden="true" />Before you connect anything</h3>
            <ul className="mt-4 grid list-disc gap-2 pl-5 text-base">{SAFETY.map((s) => <li key={s}>{s}</li>)}</ul>
          </div>
        </Section>

        {DEVICES.map((d) => (
          <Section key={d.id} id={d.id} title={`Wiring: ${d.name.toLowerCase()}`} intro={d.about}>
            <Wiring device={d} />
            <p className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-soft">
              {[['power', '3.3 V'], ['ground', 'GND'], ['signal', 'Signal']].map(([k, label]) => <span key={k} className="flex items-center gap-2"><span className="h-1 w-6 rounded" style={{ background: WIRE[k] }} />{label}</span>)}
            </p>
            <div className="mt-8"><Rows head={['Part', 'Part pin', 'ESP32 pin']} rows={wiringRows(d)} /></div>
          </Section>
        ))}

        <Section id="software" title="Connect the software to the hardware" intro="Everything is wireless and set up from your phone and this website. First choose how your collars connect.">
          <div className="mb-10"><Rows head={['Type', 'Use it for', 'Good to know']} rows={CHOICE} /></div>
          <Rows head={['Link', 'What joins them', 'How to see that it works']} rows={LINKS} />
        </Section>

        <Section id="setup" title="Connect it, step by step">
          <ol className="grid gap-7">
            {STEPS.map(([name, text], i) => (
              <li key={name} className="grid grid-cols-[auto_1fr] gap-4">
                <span className="flex size-9 items-center justify-center rounded-full bg-tag font-semibold text-navy" aria-hidden="true">{i + 1}</span>
                <div><h3 className="text-xl">{name}</h3><p className="mt-1.5 max-w-[68ch] text-base leading-relaxed">{text}</p></div>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="config" title="Values for the setup page" intro="The page shows only the fields that your device type needs.">
          <Rows head={['Field', 'Device', 'What to enter']} rows={CONFIG} />
        </Section>

        <Section id="check" title="Check that it works" intro="The small light on the ESP32 shows what the device is doing.">
          <Rows head={['Light', 'Meaning']} rows={SERIAL} />
        </Section>

        <Section id="faults" title="Fault finding">
          <Rows head={['What you see', 'What to do']} rows={PROBLEMS} />
        </Section>

        <Section id="limits" title="Good to know">
          <Rows head={['Topic', 'Detail']} rows={LIMITS} />
          <div className="mt-10"><HardwarePdfButton className="btn btn-go h-12 px-6 text-base" /></div>
        </Section>
      </main>
    </div>
  );
}
