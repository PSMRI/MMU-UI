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
 * JPEG / PNG → DICOM Secondary Capture, in the browser, before upload.
 *
 *  - Baseline JPEG: embedded unchanged as an encapsulated JPEG Baseline frame
 *    (no re-compression, no quality loss).
 *  - Other JPEGs (progressive, extended, …): re-encoded by the browser as a
 *    high-quality baseline JPEG and embedded the same way. Storing them
 *    uncompressed would make the file ~10–30× larger than the original.
 *  - PNG: decoded by the browser and stored uncompressed (lossless), as 8-bit
 *    MONOCHROME2 when the image is grey (typical X-ray) or 8-bit RGB
 *    otherwise. 16-bit PNGs are reduced to 8 bits by the browser's decoder.
 *
 * Patient module comes from the beneficiary (ID, name, birth date, sex);
 * body part / view from the selected view.
 */
import {
  DicomPatient,
  DicomPixels,
  newUid,
  readJpegBaselineInfo,
  writeSecondaryCapture,
} from './dicom-writer';

export interface DicomConversionContext {
  patient: DicomPatient;
  /** Selected view, e.g. "Chest PA". */
  view: string;
  studyInstanceUID: string;
  seriesInstanceUID: string;
  instanceNumber: number;
  date: Date;
}

export function newStudyUids(): {
  studyInstanceUID: string;
  seriesInstanceUID: string;
} {
  return { studyInstanceUID: newUid(), seriesInstanceUID: newUid() };
}

/** "Male" → "M", "Female" → "F", anything else → "O". */
export function dicomSex(gender: string | undefined): string {
  const g = (gender ?? '').trim().toLowerCase();
  if (g.startsWith('m')) return 'M';
  if (g.startsWith('f')) return 'F';
  return g ? 'O' : '';
}

const VIEW_TAGS: Record<string, { bodyPart?: string; viewPosition?: string }> =
  {
    'Chest PA': { bodyPart: 'CHEST', viewPosition: 'PA' },
    'Chest AP': { bodyPart: 'CHEST', viewPosition: 'AP' },
    'Chest Lateral': { bodyPart: 'CHEST' },
    Spine: { bodyPart: 'SPINE' },
    Abdomen: { bodyPart: 'ABDOMEN' },
    Extremity: { bodyPart: 'EXTREMITY' },
  };

export async function imageFileToDicom(
  file: File,
  ctx: DicomConversionContext
): Promise<File> {
  const isJpeg = /\.jpe?g$/i.test(file.name) || file.type === 'image/jpeg';
  let pixels: DicomPixels;
  if (isJpeg) {
    let bytes = new Uint8Array(await file.arrayBuffer());
    let info = readJpegBaselineInfo(bytes);
    if (!info) {
      bytes = await reencodeAsBaselineJpeg(file);
      info = readJpegBaselineInfo(bytes);
    }
    pixels = info
      ? {
          kind: 'jpeg-baseline',
          rows: info.rows,
          columns: info.columns,
          samplesPerPixel: info.components === 1 ? 1 : 3,
          jpeg: bytes,
        }
      : await decodeToNativePixels(file);
  } else {
    pixels = await decodeToNativePixels(file);
  }

  const tags = VIEW_TAGS[ctx.view] ?? {};
  const dicom = writeSecondaryCapture(
    ctx.patient,
    {
      studyInstanceUID: ctx.studyInstanceUID,
      seriesInstanceUID: ctx.seriesInstanceUID,
      description: ctx.view,
      bodyPartExamined: tags.bodyPart,
      viewPosition: tags.viewPosition,
      modality: 'DX',
      instanceNumber: ctx.instanceNumber,
      date: ctx.date,
    },
    pixels
  );

  const baseName = file.name.replace(/\.[^.]+$/, '');
  return new File([dicom], `${baseName}.dcm`, { type: 'application/dicom' });
}

/** Draws the image on a canvas (transparent areas white). */
async function drawToCanvas(
  file: File
): Promise<{ canvas: HTMLCanvasElement; context: CanvasRenderingContext2D }> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('The image could not be read. It may be damaged.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('The browser could not process this image.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  return { canvas, context };
}

/** Browsers' canvas JPEG encoders write baseline (sequential) JPEG. */
async function reencodeAsBaselineJpeg(file: File): Promise<Uint8Array> {
  const { canvas } = await drawToCanvas(file);
  const blob = await new Promise<Blob | null>(resolve =>
    canvas.toBlob(resolve, 'image/jpeg', 0.95)
  );
  if (!blob) throw new Error('The browser could not re-encode this image.');
  return new Uint8Array(await blob.arrayBuffer());
}

async function decodeToNativePixels(file: File): Promise<DicomPixels> {
  const { canvas, context } = await drawToCanvas(file);
  const rgba = context.getImageData(0, 0, canvas.width, canvas.height).data;

  const count = canvas.width * canvas.height;
  let grey = true;
  for (let p = 0; p < count && grey; p++) {
    const i = p * 4;
    grey = rgba[i] === rgba[i + 1] && rgba[i] === rgba[i + 2];
  }

  const data = new Uint8Array(count * (grey ? 1 : 3));
  for (let p = 0; p < count; p++) {
    const i = p * 4;
    if (grey) {
      data[p] = rgba[i];
    } else {
      data[p * 3] = rgba[i];
      data[p * 3 + 1] = rgba[i + 1];
      data[p * 3 + 2] = rgba[i + 2];
    }
  }
  return {
    kind: 'native',
    rows: canvas.height,
    columns: canvas.width,
    samplesPerPixel: grey ? 1 : 3,
    data,
  };
}
