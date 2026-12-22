/**
 * Reads legacy export files as they come out of the old system: CSV, tab or pipe delimited,
 * or fixed-width "report printed to file" text with page headers, rule lines and totals.
 */
import { allHeaderWords } from './profiles.ts';

export type Format = 'csv' | 'tsv' | 'pipe' | 'fixed';

export interface Table {
  format: Format;
  headers: string[];
  rows: string[][];
  /** Source line number (1-based) for each row, for messages the user can find in the file. */
  lines: number[];
  /** Lines dropped as page headers, rules, totals or blanks. */
  skipped: number;
}

export class ParseError extends Error {}

const NOISE = [
  /^\s*$/,
  /^[\s\-=_*.+]+$/, // rule lines
  /^\s*(\*+\s*)?(GRAND\s+)?TOTALS?\b/i,
  /^\s*\*+\s*END\s+OF\s+(REPORT|LISTING)/i,
  /^\s*(REPORT\s+)?TOTAL\s+(FOR|OF)\b/i,
  /^\s*RECORDS?\s+(PRINTED|LISTED|SELECTED)\b/i,
];

const PAGE_NO = /\bPAGE\s*:?\s*\d+\b/i;

/** "PAGE 2" marks a page header, unless the line also carries an amount or opens with an account number ("200  AD PAGE 2"). */
function isPageHeader(line: string): boolean {
  return PAGE_NO.test(line) && !/\d\.\d{2}(?!\d)/.test(line) && !/^\s*\d{2,}[A-Z0-9.\-]*(\s{2,}|[,|\t])/i.test(line);
}

function isNoise(line: string): boolean {
  return NOISE.some((r) => r.test(line)) || isPageHeader(line);
}

function normalizeHeader(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** How much a line looks like a row of column titles. */
function headerScore(cells: string[]): number {
  const words = allHeaderWords();
  let score = 0;
  for (const c of cells) {
    const n = normalizeHeader(c);
    if (!n) continue;
    if (words.has(n)) score += 2;
    else if (/^[a-z#. /-]+$/i.test(c.trim()) && c.trim().length <= 24) score += 0.25;
    if (/^[\d$(),.\-]+$/.test(c.trim())) score -= 2;
  }
  return score;
}

export function splitDelimited(text: string, delim: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else inQ = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell.trim() === '') { inQ = true; cell = ''; continue; }
    if (ch === delim) { row.push(cell); cell = ''; continue; }
    if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; continue; }
    cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function detectDelimiter(lines: string[]): { delim: string; format: Format } | null {
  const sample = lines.filter((l) => l.trim()).slice(0, 40);
  if (!sample.length) return null;
  const candidates: [string, Format][] = [[',', 'csv'], ['\t', 'tsv'], ['|', 'pipe']];
  let best: { delim: string; format: Format; score: number } | null = null;
  for (const [d, f] of candidates) {
    const counts = sample.map((l) => splitDelimited(l, d)[0]?.length - 1 || 0);
    const withDelim = counts.filter((c) => c >= 1);
    if (withDelim.length < sample.length * 0.6) continue;
    // Most common count among lines with the delimiter.
    const freq = new Map<number, number>();
    for (const c of withDelim) freq.set(c, (freq.get(c) || 0) + 1);
    const [mode, n] = [...freq.entries()].sort((a, b) => b[1] - a[1])[0];
    if (mode < 1) continue;
    const score = n / sample.length + mode / 100;
    // A fixed-width report with thousands separators also has commas; require consistency.
    if (n < sample.length * 0.5) continue;
    if (!best || score > best.score) best = { delim: d, format: f, score };
  }
  return best;
}

function parseDelimited(text: string, delim: string, format: Format): Table {
  const raw = splitDelimited(text, delim);
  let headerIdx = -1;
  let bestScore = 0;
  for (let i = 0; i < Math.min(raw.length, 30); i++) {
    const cells = raw[i];
    if (cells.filter((c) => c.trim()).length < 2) continue;
    const sc = headerScore(cells);
    if (sc > bestScore) { bestScore = sc; headerIdx = i; }
    if (sc >= 4) break;
  }
  if (headerIdx < 0) throw new ParseError('We could not find a row of column titles in this file.');
  const headers = raw[headerIdx].map((h) => h.trim());
  const headerKey = headers.map(normalizeHeader).join('|');
  const rows: string[][] = [];
  const lines: number[] = [];
  let skipped = headerIdx;
  for (let i = headerIdx + 1; i < raw.length; i++) {
    const cells = raw[i].map((c) => c.trim());
    const filled = cells.filter((c) => c);
    // A row with most of its columns filled is data even when its description mentions a page number.
    const pageHeader = filled.length <= Math.max(2, headers.length / 2) && isPageHeader(cells.join('\t'));
    if (!filled.length || pageHeader || NOISE.some((r) => r.test(cells.join(' ')) || r.test(filled[0]))) { skipped++; continue; }
    if (cells.map(normalizeHeader).join('|') === headerKey) { skipped++; continue; }
    while (cells.length < headers.length) cells.push('');
    rows.push(cells.slice(0, headers.length));
    lines.push(i + 1);
  }
  return { format, headers, rows, lines, skipped };
}

interface Label { text: string; start: number; end: number }

function headerLabels(line: string): Label[] {
  const out: Label[] = [];
  const re = /\S+(?: \S+)*/g; // words separated by single spaces stay together
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) out.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  return out;
}

function parseFixed(text: string): Table {
  const all = text.split('\n');
  let headerIdx = -1;
  let bestScore = 0;
  for (let i = 0; i < Math.min(all.length, 60); i++) {
    if (isNoise(all[i])) continue;
    const labels = headerLabels(all[i]);
    if (labels.length < 2) continue;
    const sc = headerScore(labels.map((l) => l.text));
    if (sc > bestScore + 0.5) { bestScore = sc; headerIdx = i; }
  }
  if (headerIdx < 0 || bestScore < 2) {
    throw new ParseError('We could not find a row of column titles in this report. Check that the export includes its column headings.');
  }
  const headerLine = all[headerIdx];
  const preamble = new Set(all.slice(0, headerIdx).map((l) => l.trim()).filter(Boolean));
  const headerTrim = headerLine.trim();

  const data: { line: string; no: number }[] = [];
  let skipped = headerIdx + 1;
  for (let i = headerIdx + 1; i < all.length; i++) {
    const l = all[i];
    const t = l.trim();
    if (isNoise(l) || t === headerTrim || preamble.has(t)) { skipped++; continue; }
    // Lines that look like a run date / title line repeated with a different date.
    if (headerLabels(l).length < 2) { skipped++; continue; }
    data.push({ line: l, no: i + 1 });
  }

  const width = data.reduce((w, d) => Math.max(w, d.line.length), headerLine.length);
  const occupied = new Array<boolean>(width).fill(false);
  for (const s of [headerLine, ...data.map((d) => d.line)]) {
    for (let p = 0; p < s.length; p++) if (s[p] !== ' ') occupied[p] = true;
  }
  const runs: { start: number; end: number }[] = [];
  for (let p = 0; p < width; p++) {
    if (!occupied[p]) continue;
    const start = p;
    while (p < width && occupied[p]) p++;
    runs.push({ start, end: p });
  }

  const labels = headerLabels(headerLine);
  const spans = labels.map((l) => ({ ...l, s: l.start, e: l.end }));
  for (const r of runs) {
    let target = spans.findIndex((l) => r.start < l.end && r.end > l.start);
    if (target < 0) {
      // A run with no title above it belongs to the nearest title.
      let bestD = Infinity;
      spans.forEach((l, i) => {
        const d = r.end <= l.start ? l.start - r.end : r.start - l.end;
        if (d < bestD) { bestD = d; target = i; }
      });
    }
    if (target >= 0) {
      spans[target].s = Math.min(spans[target].s, r.start);
      spans[target].e = Math.max(spans[target].e, r.end);
    }
  }
  // Keep spans in order and non-overlapping.
  for (let i = 1; i < spans.length; i++) {
    if (spans[i].s < spans[i - 1].e) spans[i].s = spans[i - 1].e;
  }

  const rows = data.map((d) => spans.map((sp) => d.line.slice(sp.s, sp.e).trim()));
  return { format: 'fixed', headers: labels.map((l) => l.text), rows, lines: data.map((d) => d.no), skipped };
}

export function parseText(input: string): Table {
  if (/^PK\u0003\u0004/.test(input) || input.startsWith('ÐÏ\u0011à')) {
    throw new ParseError('This is an Excel workbook. In Excel choose File > Save As, pick "CSV (Comma delimited)", and upload that file.');
  }
  // NULs are left over when a UTF-16 file was read as plain text.
  const text = input.replace(/\0/g, '').replace(/^[\uFEFF\uFFFD]+/, '').replace(/\r\n?/g, '\n').replace(/\f/g, '');
  if (!text.trim()) throw new ParseError('This file is empty.');
  const lines = text.split('\n');
  const delim = detectDelimiter(lines.filter((l) => !isNoise(l)));
  if (delim) {
    try {
      return parseDelimited(text, delim.delim, delim.format);
    } catch (e) {
      if (!(e instanceof ParseError)) throw e;
    }
  }
  return parseFixed(text);
}
