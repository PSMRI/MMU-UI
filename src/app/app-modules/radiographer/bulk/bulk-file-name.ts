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
 * Bulk X-ray file names: `<SERIAL>_<NAME>.<dcm|pdf|jpg|jpeg|png>`, where SERIAL
 * is the patient's camp token (tokenId), e.g. `1926_Ramesh Kumar.dcm`.
 * The first `_` ends the serial. NAME is everything after it and can be any
 * non-empty text, including `_`, `+` or an age.
 */

export type BulkFileFormat = 'DICOM' | 'PDF' | 'JPEG' | 'PNG';

export interface ParsedBulkFileName {
  tokenId: string;
  name: string;
  format: BulkFileFormat;
}

/** Supported extensions (lower case) and their format. */
export const BULK_FILE_EXTENSIONS = new Map<string, BulkFileFormat>([
  ['dcm', 'DICOM'],
  ['pdf', 'PDF'],
  ['jpg', 'JPEG'],
  ['jpeg', 'JPEG'],
  ['png', 'PNG'],
]);

export const BULK_FILE_NAME_EXAMPLE = '1926_Ramesh Kumar.dcm';

/** Returns the parsed parts, or an error message for the user. */
export function parseBulkFileName(
  fileName: string
): ParsedBulkFileName | { error: string } {
  const dot = fileName.lastIndexOf('.');
  const ext = dot > 0 ? fileName.slice(dot + 1).toLowerCase() : '';
  const format = BULK_FILE_EXTENSIONS.get(ext);
  if (!format) {
    return {
      error: 'Unsupported file type. Use DICOM (.dcm), JPEG, PNG or PDF.',
    };
  }

  const base = fileName.slice(0, dot).trim();
  const underscore = base.indexOf('_');
  const serial = base.slice(0, underscore);
  const name = base.slice(underscore + 1).trim();
  if (underscore < 1 || !/^\d+$/.test(serial) || !name) {
    return {
      error: `File name must look like ${BULK_FILE_NAME_EXAMPLE} (token_name).`,
    };
  }
  return {
    // Strip leading zeros so "01926" and "1926" are the same token.
    tokenId: serial.replace(/^0+(?=\d)/, ''),
    name,
    format,
  };
}
