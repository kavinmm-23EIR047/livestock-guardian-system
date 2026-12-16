'use client';
import Image from 'next/image';
import Link from 'next/link';
import { Building2, Check, ChevronDown, FileSpreadsheet, History, KeyRound, Database, Stethoscope, Syringe, Users, Wheat } from 'lucide-react';
import { LoginLink, StartLink, Story } from './story';
import { LanguagePicker } from '@/components/language';
import { LANGUAGES, tr } from '@/lib/i18n';
import { REPORTS } from '@/shared/schema';
import { can, TENANT_ROLES } from '@/shared/roles';
import { cx } from '@/components/ui';

const NAV = [['#how-it-works', 'How it works'], ['#features', 'Features'], ['#hardware', 'Hardware'], ['#security', 'Security'], ['#questions', 'Questions']];

const SHOWCASE = [
  ['monitoring', 'Spot a sick animal early', 'Readings outside the limits turn red, so you can find the animal in a long list at once.',
    ['Temperature and heart rate for each animal', 'Battery and connection of each collar', 'Limits your own vet can review']],
  ['gps', 'Find any animal on the map', 'Look up one animal by its tag, or watch all your farms together.',
    ['Draw farm boundaries and restricted zones', 'Alert when an animal leaves or goes missing', 'See where it walked before']],
  ['milk', 'Know what the milk earns', 'Write down each milking once. Daily totals, monthly totals and money still owed are worked out for you.',
    ['Morning and evening yield, fat and SNF', 'Sales, buyers and pending payments', 'Your best producers at a glance']],
];

const MORE = [
  [Syringe, 'Vaccination reminders', 'Reminds you before each due date and plans the next dose.'],
  [Stethoscope, 'Treatment records', 'Diagnosis, medicine, cost and next checkup for each visit.'],
  [Wheat, 'Feed and stock', 'Counts stock in and out and warns before you run low.'],
  [Users, 'Staff and tasks', 'Attendance with one tap, and who does which job today.'],
  [Building2, 'Farms and sheds', 'Several locations in one account, seen together or one by one.'],
  [FileSpreadsheet, 'Excel import', 'Bring in the cattle list you already keep in a spreadsheet.'],
];

const ALERT_STEPS = [
  ['It is checked', 'The app waits for a second reading, so a loose sensor does not cause a false alarm.'],
  ['The right people are told', 'Everyone with access sees it in the app. Email, SMS and WhatsApp are optional.'],
  ['It says what to do first', 'For a fever: isolate the animal, give water and shade, and call the vet.'],
  ['Someone closes it', 'Assign it to a person. They write what was done, and it stays in the history.'],
];

// Matches the wiring table in README.md.
const DEVICES = [
  ['One collar for each animal', [['Controller', 'ESP32'], ['Radio', 'LoRa SX127x'], ['Body temperature', 'DS18B20'], ['Heart rate', 'Analog pulse sensor'], ['Air temperature', 'DHT22 / DHT11'], ['Position', 'GPS module']]],
  ['One gateway for the farm', [['Controller', 'ESP32'], ['Radio', 'LoRa SX127x'], ['Internet', 'Farm Wi-Fi'], ['When offline', 'Holds up to 600 readings'], ['Identity', 'Its own device key']]],
];

const SAFETY = [
  [Database, 'A separate database', 'Each farm is connected to its own Firebase project. Farms never share one.'],
  [KeyRound, 'An encrypted key', 'Your Firebase key is encrypted before it is stored and is never shown again.'],
  [History, 'A record of changes', 'The activity log shows who changed what, and when, for 180 days.'],
];

// Task, permission module and level. The ticks come from the same table the app enforces.
const ACCESS = [
  ['See live health', 'monitoring', 'r'], ['Record milk', 'milk', 'w'], ['Update cattle', 'cattle', 'w'], ['Record vaccinations', 'vaccination', 'w'],
  ['Write vet records', 'vet', 'w'], ['Manage devices', 'devices', 'w'], ['Add users', 'users', 'w'],
];
const SHORT_ROLE = { owner: 'Owner', manager: 'Manager', vet: 'Vet', supervisor: 'Supervisor', employee: 'Employee' };

const STEPS = [
  ['Create your account', 'Enter your name and farm name. You can open a demo farm with 60 simulated cattle straight away.'],
  ['Connect your Firebase', 'Make a Firebase project, download its key and choose the file in the app. It takes about five minutes.'],
  ['Add cattle and collars', 'Type animals in or import a spreadsheet. A new collar appears in the app the first time it sends a reading.'],
];

const QUESTIONS = [
  ['Can I use it without sensors?', 'Yes. Cattle, milk, stock, vaccination, staff and reports all work without any hardware. Add collars when you are ready.'],
  ['Which languages can I use?', 'English, Tamil, Hindi, Telugu, Kannada and Malayalam. Choose one at the top of the page. Technical setup guides and downloaded reports are in English.'],
  ['Does it replace a veterinary doctor?', 'No. Alerts are an early warning. Heart rate in particular depends on how well the sensor touches the skin, so check the animal and call your vet.'],
  ['Can other customers see my farm?', 'No. Each farm is connected to a separate Firebase project, and your key is encrypted before it is stored.'],
];

const wrap = 'mx-auto w-full max-w-[1200px] px-5 md:px-8';
const space = 'scroll-mt-16 py-20 md:py-28';
const h2 = 'text-[clamp(2rem,4vw,3rem)] leading-[1.12] tracking-[-0.02em]';

/** A real screen of the app, taken from the demo farm. Phones see it zoomed in, without the side menu. */
function Screen({ name, alt, priority }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white shadow-[0_24px_60px_-24px_rgb(11_31_58/0.35)]">
      <Image src={`/home/screen-${name}.webp`} alt={alt} width={2040} height={1275} sizes="(min-width: 1200px) 1140px, 100vw" priority={priority} className="-ml-[33%] block h-auto w-[166%] max-w-none sm:ml-0 sm:w-full" />
    </div>
  );
}

export default function Home() {
  const facts = [['600', 'readings kept when the internet is down'], ['90', 'days of detailed history, or up to 365'], [Object.keys(REPORTS).length, 'reports as PDF, Excel or CSV'], [LANGUAGES.length, 'languages to work in']];
  return (
    <div className="site bg-white">
      <a href="#features" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-white focus:p-3">{tr('Skip to features')}</a>
      <header className="fixed inset-x-0 top-0 z-40 border-b border-line bg-white">
        <div className={cx(wrap, 'flex h-16 items-center gap-4')}>
          <Link href="/" className="whitespace-nowrap text-lg font-bold tracking-[-0.01em] text-navy">Livestock Guardian</Link>
          <nav aria-label={tr('Main')} className="site-nav ml-auto hidden gap-6 text-[15px] font-medium text-navy min-[1180px]:flex">
            {NAV.map(([href, label]) => <a key={href} href={href} className="whitespace-nowrap underline-offset-4 hover:underline">{tr(label)}</a>)}
          </nav>
          <div className="ml-auto flex items-center gap-3 min-[1180px]:ml-3">
            <LanguagePicker />
            <span className="hidden items-center gap-3 sm:flex"><LoginLink className="whitespace-nowrap px-1 font-semibold text-navy underline-offset-4 hover:underline" /></span>
            <span className="site-start hidden md:block"><StartLink /></span>
          </div>
        </div>
      </header>

      <main>
        <Story />

        <section id="features" className={cx(space, 'pb-0 md:pb-0')}>
          <div className={wrap}>
            <div className="mx-auto max-w-[720px] text-center">
              <h2 className={h2}>{tr('See the whole herd on one screen')}</h2>
              <p className="mt-5 text-lg leading-relaxed text-soft">{tr('One square for each animal, with the ones that need help first. Below it: milk, alerts, devices and vaccinations for today.')}</p>
            </div>
            <div className="mt-12 md:mt-14"><Screen name="dashboard" alt={tr('Dashboard')} /></div>
            <p className="mt-4 text-center text-sm text-soft">{tr('These screens show the demo farm, with simulated cattle.')}</p>
            <dl className="mt-14 grid grid-cols-2 gap-x-8 gap-y-10 border-y border-line py-10 lg:grid-cols-4">
              {facts.map(([n, text]) => (
                <div key={text} className="flex flex-col-reverse justify-end gap-1"><dt className="max-w-[24ch] text-[15px] leading-snug text-soft">{tr(text)}</dt><dd className="text-4xl font-semibold tracking-[-0.02em] text-navy">{n}</dd></div>
              ))}
            </dl>
          </div>
        </section>

        <section className={space}>
          <div className={cx(wrap, 'grid gap-24 md:gap-32')}>
            {SHOWCASE.map(([image, title, text, points], i) => (
              <div key={image} className="grid items-center gap-10 lg:grid-cols-12 lg:gap-14">
                <div className={cx('lg:col-span-5', i % 2 && 'lg:order-2')}>
                  <h2 className="text-[clamp(1.75rem,3vw,2.375rem)] leading-[1.18] tracking-[-0.015em]">{tr(title)}</h2>
                  <p className="mt-4 text-lg leading-relaxed text-soft">{tr(text)}</p>
                  <ul className="mt-7 grid gap-3.5">
                    {points.map((p) => <li key={p} className="flex gap-3 text-base leading-snug"><Check className="mt-px size-5 shrink-0 text-field" strokeWidth={2.75} aria-hidden="true" />{tr(p)}</li>)}
                  </ul>
                </div>
                <div className="lg:col-span-7"><Screen name={image} alt={tr(title)} /></div>
              </div>
            ))}
          </div>
        </section>

        <section className={cx(space, 'bg-mist')}>
          <div className={wrap}>
            <h2 className={cx(h2, 'max-w-[20ch]')}>{tr('The rest of the farm work is in here too')}</h2>
            <div className="mt-12 grid gap-x-12 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
              {MORE.map(([Icon, name, text]) => (
                <div key={name} className="border-t-2 border-navy pt-5">
                  <Icon className="size-7 text-field" strokeWidth={1.75} aria-hidden="true" />
                  <h3 className="mt-4 text-xl">{tr(name)}</h3>
                  <p className="mt-2 text-base leading-relaxed text-soft">{tr(text)}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className={cx(space, 'overflow-hidden bg-navy')}>
          <div className={cx(wrap, 'grid items-center gap-14 lg:grid-cols-[1fr_340px] lg:gap-24')}>
            <div>
              <h2 className={cx(h2, 'max-w-[18ch] text-white!')}>{tr('What happens when a reading is wrong')}</h2>
              <ol className="mt-12 grid gap-9">
                {ALERT_STEPS.map(([name, text], i) => (
                  <li key={name} className="grid grid-cols-[auto_1fr] gap-5">
                    <span className="flex size-9 items-center justify-center rounded-full bg-tag font-semibold text-navy" aria-hidden="true">{i + 1}</span>
                    <div><h3 className="text-xl text-white!">{tr(name)}</h3><p className="mt-1.5 max-w-[52ch] text-base leading-relaxed text-navy-3">{tr(text)}</p></div>
                  </li>
                ))}
              </ol>
            </div>
            <div className="mx-auto w-full max-w-[300px] overflow-hidden rounded-[34px] border-[9px] border-navy-2 bg-white lg:max-w-none">
              <Image src="/home/screen-phone.webp" alt={tr('Alerts and notifications')} width={780} height={1600} sizes="340px" className="block h-auto w-full" />
            </div>
          </div>
        </section>

        <section id="hardware" className={space}>
          <div className={wrap}>
            <div className="max-w-[640px]">
              <h2 className={h2}>{tr('The hardware you need')}</h2>
              <p className="mt-5 text-lg leading-relaxed text-soft">{tr('Common parts, and the firmware for both devices is included. You can also run the farm records without any hardware.')}</p>
            </div>
            <div className="mt-12 grid gap-12 lg:grid-cols-2 lg:gap-16">
              {DEVICES.map(([name, parts]) => (
                <div key={name}>
                  <h3 className="border-b-4 border-tag pb-4 text-2xl">{tr(name)}</h3>
                  <dl>
                    {parts.map(([k, v]) => <div key={k} className="grid grid-cols-2 gap-4 border-b border-line py-3.5 text-base"><dt className="text-soft">{tr(k)}</dt><dd className="font-medium text-navy">{tr(v)}</dd></div>)}
                  </dl>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="security" className={cx(space, 'bg-mist')}>
          <div className={wrap}>
            <h2 className={h2}>{tr('Your farm data belongs to you')}</h2>
            <div className="mt-12 grid gap-10 md:grid-cols-3 md:gap-12">
              {SAFETY.map(([Icon, name, text]) => (
                <div key={name}><Icon className="size-7 text-field" strokeWidth={1.75} aria-hidden="true" /><h3 className="mt-4 text-xl">{tr(name)}</h3><p className="mt-2 text-base leading-relaxed text-soft">{tr(text)}</p></div>
              ))}
            </div>
            <div className="mt-16 rounded-2xl bg-white p-6 md:mt-20 md:p-10">
              <h3 className="text-2xl md:text-[1.75rem]">{tr('Each person gets the access their job needs')}</h3>
              <p className="mt-3 max-w-[68ch] text-base leading-relaxed text-soft">{tr('Give everyone their own login. The farm owner decides who has which role and can switch an account off at any time.')}</p>
              <div className="mt-8 overflow-x-auto" tabIndex={0} role="region" aria-label={tr('Each person gets the access their job needs')}>
                <table className="w-full min-w-[680px] text-left text-[15px]">
                  <thead>
                    <tr className="border-b-2 border-navy text-navy">
                      <th className="py-3 pr-3"><span className="sr-only">{tr('Task')}</span></th>
                      {TENANT_ROLES.map((r) => <th key={r} className="w-[15%] px-2 py-3 text-center align-bottom font-semibold leading-tight">{tr(SHORT_ROLE[r])}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {ACCESS.map(([name, module, level]) => (
                      <tr key={name} className="border-b border-line last:border-0">
                        <th scope="row" className="py-3.5 pr-3 font-medium">{tr(name)}</th>
                        {TENANT_ROLES.map((r) => (
                          <td key={r} className="px-2 py-3.5">
                            {can(r, module, level) && <Check className="mx-auto size-5 text-field" strokeWidth={2.75} aria-hidden="true" />}
                            <span className="sr-only">{can(r, module, level) ? tr('Yes') : tr('No')}</span>
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>

        <section id="setup" className={space}>
          <div className={wrap}>
            <h2 className={h2}>{tr('Set up in three steps')}</h2>
            <ol className="mt-12 grid gap-12 md:grid-cols-3 md:gap-12">
              {STEPS.map(([name, text], i) => (
                <li key={name}>
                  <span className="ear-tag ear-tag-big" aria-hidden="true">{i + 1}</span>
                  <h3 className="mt-6 text-2xl">{tr(name)}</h3>
                  <p className="mt-2.5 max-w-[42ch] text-base leading-relaxed text-soft">{tr(text)}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="questions" className={cx(space, 'border-t border-line')}>
          <div className={cx(wrap, 'grid gap-10 lg:grid-cols-[1fr_1.9fr] lg:gap-16')}>
            <h2 className={h2}>{tr('Common questions')}</h2>
            <div className="border-t border-line">
              {QUESTIONS.map(([q, a]) => (
                <details key={q} className="group border-b border-line">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-5 text-lg font-semibold text-navy [&::-webkit-details-marker]:hidden">{tr(q)}<ChevronDown className="size-5 shrink-0 text-soft transition-transform group-open:rotate-180" aria-hidden="true" /></summary>
                  <p className="max-w-[66ch] pb-6 text-base leading-relaxed">{tr(a)}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-field">
          <div className={cx(wrap, 'flex flex-wrap items-center justify-between gap-x-12 gap-y-8 py-16 md:py-20')}>
            <div>
              <h2 className={cx(h2, 'text-white!')}>{tr('Walk through a demo farm first')}</h2>
              <p className="mt-4 max-w-[56ch] text-lg leading-relaxed text-white">{tr('Create an account and choose Open demo farm. You can look around before you connect anything.')}</p>
            </div>
            <StartLink className="btn h-13 border-white bg-white px-7 text-base" />
          </div>
        </section>
      </main>

      <footer className="bg-navy py-14 text-navy-3">
        <div className={cx(wrap, 'grid gap-10 sm:grid-cols-[2fr_1fr_1fr]')}>
          <div><p className="text-lg font-bold text-white">Livestock Guardian</p><p className="mt-2 max-w-[36ch] leading-relaxed">{tr('Cattle health, GPS and farm records in one place.')}</p></div>
          <nav aria-label={tr('Product')} className="grid content-start gap-2.5"><p className="font-semibold text-white">{tr('Product')}</p>{NAV.map(([href, label]) => <a key={href} href={href} className="hover:text-white">{tr(label)}</a>)}</nav>
          <nav aria-label={tr('Account')} className="grid content-start justify-items-start gap-2.5"><p className="font-semibold text-white">{tr('Account')}</p><LoginLink className="hover:text-white" /><StartLink className="hover:text-white" /></nav>
        </div>
      </footer>
    </div>
  );
}
