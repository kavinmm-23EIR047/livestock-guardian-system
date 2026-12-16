// The hardware guide as a PDF report. Content comes from shared/hardware.js.
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { CHOICE, CONFIG, DEVICES, FLOW, LIMITS, LINKS, PARTS, PROBLEMS, SAFETY, SERIAL, STEPS, wiringLayout } from '../shared/hardware.js';

const NAVY = [11, 31, 58], SOFT = [82, 99, 122], LINE = [216, 224, 233], MIST = [241, 244, 247], FIELD = [30, 127, 79], TAG = [247, 197, 43], DANGER = [180, 35, 24];
const WIRE = { power: DANGER, ground: NAVY, signal: FIELD };
const M = 16, PAGE_W = 210, PAGE_H = 297, WIDTH = PAGE_W - 2 * M, BOTTOM = PAGE_H - 18;

export function buildHardwarePdf() {
  const doc = new jsPDF();
  doc.setProperties({ title: 'Livestock Guardian: hardware connection guide' });
  let y = 0;
  const room = (h) => { if (y + h > BOTTOM) { doc.addPage(); y = 20; } };
  const font = (size, color = NAVY, style = 'normal') => doc.setFont('helvetica', style).setFontSize(size).setTextColor(...color);
  const para = (s, { x = M, w = WIDTH, size = 10, color = SOFT } = {}) => {
    font(size, color);
    const lines = doc.splitTextToSize(s, w);
    room(lines.length * size * 0.46);
    doc.text(lines, x, y);
    y += lines.length * size * 0.46;
  };
  let section = 0;
  const heading = (s, keep = 40) => {
    y += 7;
    room(keep);
    doc.setFillColor(...TAG).rect(M, y - 4.6, 1.6, 6, 'F');
    section += 1;
    font(14, NAVY, 'bold').text(`${section}. ${s}`, M + 4.5, y);
    y += 7;
  };
  const table = (head, body, columnStyles = {}) => {
    autoTable(doc, {
      startY: y - 1, margin: { left: M, right: M, top: 20, bottom: 18 }, head: [head], body, columnStyles, theme: 'plain', rowPageBreak: 'avoid',
      styles: { fontSize: 9, cellPadding: { vertical: 1.35, horizontal: 2.2 }, textColor: NAVY, lineColor: LINE, lineWidth: { bottom: 0.2 } },
      headStyles: { fillColor: NAVY, textColor: 255, fontStyle: 'bold' },
    });
    y = doc.lastAutoTable.finalY + 4;
  };

  // Title
  doc.setFillColor(...NAVY).rect(0, 0, PAGE_W, 44, 'F').setFillColor(...TAG).rect(0, 44, PAGE_W, 1.6, 'F');
  font(10, TAG, 'bold').text('LIVESTOCK GUARDIAN', M, 16);
  font(22, [255, 255, 255], 'bold').text('Hardware connection guide', M, 27);
  font(10, [169, 187, 212]).text('Parts, wiring, setup and fault finding for the cattle collar and the farm gateway', M, 35);
  y = 52;

  heading('How it connects');
  const gap = 6, w = (WIDTH - gap * 4) / 5;
  FLOW.forEach(([name, text, link], i) => {
    const x = M + i * (w + gap);
    doc.setFillColor(...MIST).setDrawColor(...LINE).setLineWidth(0.3).roundedRect(x, y - 2, w, 21, 2, 2, 'FD');
    font(9.5, NAVY, 'bold').text(name, x + w / 2, y + 5, { align: 'center' });
    font(7.5, SOFT).text(doc.splitTextToSize(text, w - 3), x + w / 2, y + 10, { align: 'center' });
    if (link) {
      doc.setDrawColor(...FIELD).setLineWidth(0.6).line(x + w + 0.6, y + 8.5, x + w + gap - 2, y + 8.5);
      doc.setFillColor(...FIELD).triangle(x + w + gap - 2.4, y + 7.3, x + w + gap - 2.4, y + 9.7, x + w + gap - 0.5, y + 8.5, 'F');
      font(7, FIELD).text(link, x + w + gap / 2, y + 23, { align: 'center' });
    }
  });
  y += 27;

  heading('Parts you need');
  table(['Part', 'How many', 'What it does'], PARTS, { 0: { cellWidth: 66, fontStyle: 'bold' }, 1: { cellWidth: 50 } });

  heading('Before you connect anything');
  SAFETY.forEach((s) => { room(6); doc.setFillColor(...DANGER).circle(M + 1.6, y - 1.2, 0.8, 'F'); para(s, { x: M + 5, w: WIDTH - 5, color: NAVY }); y += 1.4; });

  for (const d of DEVICES) {
    const g = wiringLayout(d);
    const k = WIDTH / 760; // the same scale for both devices
    heading(`Wiring: ${d.name.toLowerCase()}`, g.height * k + 26);
    para(d.about);
    y += 3;
    const X = (v) => M + v * k, Y = (v) => y + v * k;
    doc.setFillColor(...NAVY).roundedRect(X(g.chip.x), Y(0), g.chip.w * k, g.chip.h * k, 2, 2, 'F');
    font(10, [255, 255, 255], 'bold').text('ESP32', X(g.chip.x + g.chip.w / 2), Y(16), { align: 'center' });
    for (const b of g.boxes) {
      doc.setFillColor(...MIST).setDrawColor(...LINE).setLineWidth(0.3).roundedRect(X(b.x), Y(b.y), b.w * k, b.h * k, 1.5, 1.5, 'FD');
      font(8, NAVY, 'bold').text(b.name, X(b.x + 10), Y(b.y + 16));
      font(6.8, SOFT).text(b.note, X(b.x + 10), Y(b.y + b.h - 7));
    }
    for (const l of g.wires) {
      const left = l.side === 'left';
      doc.setDrawColor(...WIRE[l.kind]).setLineWidth(0.5).line(X(l.x1), Y(l.y), X(l.x2), Y(l.y));
      doc.setFillColor(...WIRE[l.kind]).circle(X(l.x1), Y(l.y), 0.7, 'F').circle(X(l.x2), Y(l.y), 0.7, 'F');
      font(7.5, NAVY).text(l.pin, X(left ? l.x1 - 8 : l.x2 + 8), Y(l.y + 4), { align: left ? 'right' : 'left' });
      font(7.5, [255, 255, 255]).text(l.to, X(left ? l.x2 + 7 : l.x1 - 7), Y(l.y + 4), { align: left ? 'left' : 'right' });
    }
    y += g.height * k + 6;
    let x = M;
    for (const [kind, label] of [['power', '3.3 V'], ['ground', 'GND'], ['signal', 'Signal']]) {
      doc.setDrawColor(...WIRE[kind]).setLineWidth(0.8).line(x, y - 1, x + 6, y - 1);
      font(8, SOFT).text(label, x + 8, y);
      x += 26;
    }
    y += 5;
    if (d.right.length) {
      table(['Part', 'Part pin > ESP32 pin'], [...d.left, ...d.right].map((m) => [m.name, m.pins.map(([pin, to]) => `${pin} > ${to}`).join('    ')]), { 0: { cellWidth: 52, fontStyle: 'bold' } });
    }
  }

  heading('Connect the software to the hardware');
  para('Everything is wireless and set up from your phone and the website. First choose how your collars connect.');
  y += 2;
  table(['Type', 'Use it for', 'Good to know'], CHOICE, { 0: { cellWidth: 42, fontStyle: 'bold' }, 1: { cellWidth: 66 } });
  y += 3;
  table(['Link', 'What joins them', 'How to see that it works'], LINKS, { 0: { cellWidth: 42, fontStyle: 'bold' }, 1: { cellWidth: 74 } });

  heading('Connect it, step by step');
  STEPS.forEach(([name, text], i) => {
    font(10);
    room(8 + doc.splitTextToSize(text, WIDTH - 10).length * 4.6);
    doc.setFillColor(...FIELD).circle(M + 3, y, 3, 'F');
    font(9, [255, 255, 255], 'bold').text(String(i + 1), M + 3, y + 1.1, { align: 'center' });
    font(10.5, NAVY, 'bold').text(name, M + 9, y + 1.2);
    y += 6.4;
    para(text, { x: M + 9, w: WIDTH - 10 });
    y += 1.4;
  });

  heading('Values for the setup page');
  table(['Field', 'Device', 'What to enter'], CONFIG, { 0: { cellWidth: 50, fontStyle: 'bold' }, 1: { cellWidth: 42 } });

  heading('Check that it works');
  para('The small light on the ESP32 shows what the device is doing.');
  y += 2;
  table(['Light', 'Meaning'], SERIAL, { 0: { cellWidth: 50, fontStyle: 'bold' } });

  heading('Fault finding');
  table(['What you see', 'What to do'], PROBLEMS, { 0: { cellWidth: 70, fontStyle: 'bold' } });

  heading('Good to know');
  table(['Topic', 'Detail'], LIMITS, { 0: { cellWidth: 36, fontStyle: 'bold' } });

  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    font(8, SOFT).text('Livestock Guardian: hardware connection guide', M, PAGE_H - 9).text(`Page ${p} of ${pages}`, PAGE_W - M, PAGE_H - 9, { align: 'right' });
  }
  return doc;
}
