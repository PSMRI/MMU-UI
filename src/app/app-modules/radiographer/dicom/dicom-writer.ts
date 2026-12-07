/*
 * AMRIT – Accessible Medical Records via Integrated Technology
 * Integrated EHR (Electronic Health Records) Solution
 *
 * Copyright (C) "Piramal Swasthya Management and Research Institute"
 *
 * This file is part of AMRIT.
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see https://www.gnu.org/licenses/.
 */

/**
 * Minimal DICOM Part 10 writer for Secondary Capture images (no DOM, no
 * dependencies). Explicit VR Little Endian dataset; pixel data either native
 * (uncompressed) or an encapsulated JPEG Baseline frame.
 */

export const SECONDARY_CAPTURE_SOP_CLASS = '1.2.840.10008.5.1.4.1.1.7';
export const TS_EXPLICIT_LE = '1.2.840.10008.1.2.1';
export const TS_JPEG_BASELINE = '1.2.840.10008.1.2.4.50';
/** UID root for UUID-derived UIDs (PS3.5 B.2). */
const IMPLEMENTATION_CLASS_UID = '2.25.180474301928348271720493918723410935297';
const IMPLEMENTATION_VERSION = 'AMRIT_MMU_1';

export interface DicomPatient {
  /** Beneficiary ID → Patient ID (0010,0020). */
  id: string;
  name: string;
  /** yyyy-mm-dd or empty. */
  birthDate?: string;
  /** 'M' | 'F' | 'O' | ''. */
  sex?: string;
  /** Age in years → Patient's Age (0010,1010), when no birth date is known. */
  ageYears?: number;
}

export interface DicomStudy {
  studyInstanceUID: string;
  seriesInstanceUID: string;
  description?: string;
  bodyPartExamined?: string;
  viewPosition?: string;
  modality: string;
  instanceNumber: number;
  date: Date;
}

export type DicomPixels =
  | {
      kind: 'native';
      rows: number;
      columns: number;
      /** 1 = MONOCHROME2, 3 = RGB (interleaved). 8 bits per sample. */
      samplesPerPixel: 1 | 3;
      data: Uint8Array;
    }
  | {
      kind: 'jpeg-baseline';
      rows: number;
      columns: number;
      samplesPerPixel: 1 | 3;
      /** The original JPEG file, embedded unchanged. */
      jpeg: Uint8Array;
    };

/** "2.25.<decimal of 128 random bits>" (PS3.5 B.2). */
export function newUid(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let value = BigInt(0);
  bytes.forEach(b => (value = value * BigInt(256) + BigInt(b)));
  return `2.25.${value.toString()}`;
}

// ── Encoding ──

const LONG_VRS = new Set(['OB', 'OW', 'OF', 'SQ', 'UT', 'UN']);

class ByteWriter {
  private chunks: Uint8Array[] = [];
  length = 0;

  bytes(b: Uint8Array): void {
    this.chunks.push(b);
    this.length += b.length;
  }

  u16(v: number): void {
    const b = new Uint8Array(2);
    new DataView(b.buffer).setUint16(0, v, true);
    this.bytes(b);
  }

  u32(v: number): void {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, v, true);
    this.bytes(b);
  }

  tag(group: number, element: number): void {
    this.u16(group);
    this.u16(element);
  }

  concat(): Uint8Array {
    const out = new Uint8Array(this.length);
    let offset = 0;
    this.chunks.forEach(c => {
      out.set(c, offset);
      offset += c.length;
    });
    return out;
  }
}

function ascii(text: string): Uint8Array {
  // DICOM default character repertoire; drop anything outside printable ASCII.
  const clean = text.replace(/[^\x20-\x7E]/g, '');
  const out = new Uint8Array(clean.length);
  for (let i = 0; i < clean.length; i++) out[i] = clean.charCodeAt(i);
  return out;
}

/** Patient / study text: UTF-8, declared via Specific Character Set ISO_IR 192. */
function utf8(text: string): Uint8Array {
  // Backslash separates multiple values in DICOM; a name must not contain one.
  return new TextEncoder().encode(text.replace(/\\/g, ''));
}

function padEven(value: Uint8Array, pad: number): Uint8Array {
  if (value.length % 2 === 0) return value;
  const out = new Uint8Array(value.length + 1);
  out.set(value);
  out[value.length] = pad;
  return out;
}

function element(
  w: ByteWriter,
  group: number,
  elem: number,
  vr: string,
  value: Uint8Array
): void {
  w.tag(group, elem);
  w.bytes(ascii(vr));
  if (LONG_VRS.has(vr)) {
    w.u16(0);
    w.u32(value.length);
  } else {
    w.u16(value.length);
  }
  w.bytes(value);
}

// Free-text VRs that may carry non-ASCII names (Hindi, etc.).
const TEXT_VRS = new Set(['PN', 'LO', 'SH']);

function str(
  w: ByteWriter,
  group: number,
  elem: number,
  vr: string,
  text: string
): void {
  const value = TEXT_VRS.has(vr) ? utf8(text) : ascii(text);
  element(w, group, elem, vr, padEven(value, vr === 'UI' ? 0 : 0x20));
}

function us(w: ByteWriter, group: number, elem: number, v: number): void {
  const b = new Uint8Array(2);
  new DataView(b.buffer).setUint16(0, v, true);
  element(w, group, elem, 'US', b);
}

function dicomDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

function dicomTime(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** "Sunita Devi" → "Devi^Sunita" (family^given). */
function personName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] ?? '';
  const family = parts.pop()!;
  return `${family}^${parts.join(' ')}`;
}

/** Builds a complete DICOM Part 10 file. */
export function writeSecondaryCapture(
  patient: DicomPatient,
  study: DicomStudy,
  pixels: DicomPixels
): Uint8Array {
  const sopInstanceUID = newUid();
  const transferSyntax =
    pixels.kind === 'native' ? TS_EXPLICIT_LE : TS_JPEG_BASELINE;

  // ── File meta information (group 0002) ──
  const meta = new ByteWriter();
  element(meta, 0x0002, 0x0001, 'OB', new Uint8Array([0, 1]));
  str(meta, 0x0002, 0x0002, 'UI', SECONDARY_CAPTURE_SOP_CLASS);
  str(meta, 0x0002, 0x0003, 'UI', sopInstanceUID);
  str(meta, 0x0002, 0x0010, 'UI', transferSyntax);
  str(meta, 0x0002, 0x0012, 'UI', IMPLEMENTATION_CLASS_UID);
  str(meta, 0x0002, 0x0013, 'SH', IMPLEMENTATION_VERSION);
  const metaBytes = meta.concat();

  // ── Dataset (ascending tag order) ──
  const ds = new ByteWriter();
  const birth = (patient.birthDate ?? '').replace(/-/g, '').slice(0, 8);
  str(ds, 0x0008, 0x0005, 'CS', 'ISO_IR 192');
  str(ds, 0x0008, 0x0008, 'CS', 'DERIVED\\SECONDARY');
  str(ds, 0x0008, 0x0016, 'UI', SECONDARY_CAPTURE_SOP_CLASS);
  str(ds, 0x0008, 0x0018, 'UI', sopInstanceUID);
  str(ds, 0x0008, 0x0020, 'DA', dicomDate(study.date));
  str(ds, 0x0008, 0x0023, 'DA', dicomDate(study.date));
  str(ds, 0x0008, 0x0030, 'TM', dicomTime(study.date));
  str(ds, 0x0008, 0x0033, 'TM', dicomTime(study.date));
  str(ds, 0x0008, 0x0050, 'SH', '');
  str(ds, 0x0008, 0x0060, 'CS', study.modality);
  str(ds, 0x0008, 0x0064, 'CS', 'WSD');
  str(ds, 0x0008, 0x0090, 'PN', '');
  if (study.description)
    str(ds, 0x0008, 0x1030, 'LO', study.description.slice(0, 64));
  str(ds, 0x0010, 0x0010, 'PN', personName(patient.name).slice(0, 64));
  str(ds, 0x0010, 0x0020, 'LO', patient.id);
  str(ds, 0x0010, 0x0030, 'DA', /^\d{8}$/.test(birth) ? birth : '');
  str(ds, 0x0010, 0x0040, 'CS', patient.sex ?? '');
  const age = patient.ageYears;
  if (age !== undefined && Number.isInteger(age) && age >= 0 && age <= 999) {
    str(ds, 0x0010, 0x1010, 'AS', `${String(age).padStart(3, '0')}Y`);
  }
  if (study.bodyPartExamined)
    str(ds, 0x0018, 0x0015, 'CS', study.bodyPartExamined);
  if (study.viewPosition) str(ds, 0x0018, 0x5101, 'CS', study.viewPosition);
  str(ds, 0x0020, 0x000d, 'UI', study.studyInstanceUID);
  str(ds, 0x0020, 0x000e, 'UI', study.seriesInstanceUID);
  str(ds, 0x0020, 0x0010, 'SH', '');
  str(ds, 0x0020, 0x0011, 'IS', '1');
  str(ds, 0x0020, 0x0013, 'IS', String(study.instanceNumber));
  str(ds, 0x0020, 0x0020, 'CS', '');
  us(ds, 0x0028, 0x0002, pixels.samplesPerPixel);
  str(
    ds,
    0x0028,
    0x0004,
    'CS',
    pixels.samplesPerPixel === 1
      ? 'MONOCHROME2'
      : pixels.kind === 'native'
        ? 'RGB'
        : 'YBR_FULL_422'
  );
  if (pixels.samplesPerPixel === 3) us(ds, 0x0028, 0x0006, 0);
  us(ds, 0x0028, 0x0010, pixels.rows);
  us(ds, 0x0028, 0x0011, pixels.columns);
  us(ds, 0x0028, 0x0100, 8);
  us(ds, 0x0028, 0x0101, 8);
  us(ds, 0x0028, 0x0102, 7);
  us(ds, 0x0028, 0x0103, 0);
  if (pixels.kind === 'jpeg-baseline') {
    str(ds, 0x0028, 0x2110, 'CS', '01'); // lossy image compression
  }

  if (pixels.kind === 'native') {
    element(ds, 0x7fe0, 0x0010, 'OB', padEven(pixels.data, 0));
  } else {
    // Encapsulated: undefined length, empty offset table, one fragment.
    ds.tag(0x7fe0, 0x0010);
    ds.bytes(ascii('OB'));
    ds.u16(0);
    ds.u32(0xffffffff);
    ds.tag(0xfffe, 0xe000);
    ds.u32(0);
    const frame = padEven(pixels.jpeg, 0);
    ds.tag(0xfffe, 0xe000);
    ds.u32(frame.length);
    ds.bytes(frame);
    ds.tag(0xfffe, 0xe0dd);
    ds.u32(0);
  }
  const dsBytes = ds.concat();

  // ── Preamble + "DICM" + meta group length + meta + dataset ──
  const out = new ByteWriter();
  out.bytes(new Uint8Array(128));
  out.bytes(ascii('DICM'));
  const groupLength = new Uint8Array(4);
  new DataView(groupLength.buffer).setUint32(0, metaBytes.length, true);
  element(out, 0x0002, 0x0000, 'UL', groupLength);
  out.bytes(metaBytes);
  out.bytes(dsBytes);
  return out.concat();
}

/**
 * Width / height / components of a baseline (SOF0) 8-bit JPEG, else null.
 * Also null for Adobe RGB-coded JPEGs: the writer labels colour as YBR, so
 * those go through re-encoding instead.
 */
export function readJpegBaselineInfo(
  jpeg: Uint8Array
): { rows: number; columns: number; components: number } | null {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return null;
  let i = 2;
  let adobeRgb = false;
  while (i + 4 < jpeg.length) {
    if (jpeg[i] !== 0xff) return null;
    const marker = jpeg[i + 1];
    if (marker === 0xff) {
      i++;
      continue;
    }
    const length = (jpeg[i + 2] << 8) | jpeg[i + 3];
    // APP14 "Adobe" with colour transform 0 = components stored as RGB.
    if (
      marker === 0xee &&
      String.fromCharCode(...Array.from(jpeg.subarray(i + 4, i + 9))) ===
        'Adobe' &&
      jpeg[i + 15] === 0
    ) {
      adobeRgb = true;
    }
    if (marker === 0xc0) {
      const precision = jpeg[i + 4];
      const rows = (jpeg[i + 5] << 8) | jpeg[i + 6];
      const columns = (jpeg[i + 7] << 8) | jpeg[i + 8];
      const components = jpeg[i + 9];
      if (precision !== 8 || !rows || !columns) return null;
      if (components !== 1 && components !== 3) return null;
      if (components === 3 && adobeRgb) return null;
      return { rows, columns, components };
    }
    // Progressive, lossless, arithmetic, … are not JPEG Baseline.
    if (
      marker >= 0xc1 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      return null;
    }
    if (marker === 0xda || marker === 0xd9) return null;
    i += 2 + length;
  }
  return null;
}
