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

import { parseBulkFileName } from './bulk-file-name';

describe('parseBulkFileName', () => {
  it('reads token and name from a DICOM name', () => {
    expect(parseBulkFileName('1926_Ramesh Kumar.dcm')).toEqual({
      tokenId: '1926',
      name: 'Ramesh Kumar',
      format: 'DICOM',
    });
  });

  it('takes everything after the first underscore as the name', () => {
    expect(parseBulkFileName('7_Anita_Devi+32.PDF')).toEqual({
      tokenId: '7',
      name: 'Anita_Devi+32',
      format: 'PDF',
    });
  });

  it('accepts any non-empty name', () => {
    for (const name of [
      '1926_Ramesh.dcm',
      '1926_Ramesh+45.dcm',
      '1926_chest pa.dcm',
      '1926_x.dcm',
    ]) {
      expect('tokenId' in parseBulkFileName(name))
        .withContext(name)
        .toBeTrue();
    }
  });

  it('treats leading zeros as the same token', () => {
    const r = parseBulkFileName('01926_Ramesh.dcm');
    expect('tokenId' in r && r.tokenId).toBe('1926');
  });

  it('accepts JPEG and PNG images', () => {
    for (const [name, format] of [
      ['1926_Ramesh.jpg', 'JPEG'],
      ['1926_Ramesh.JPEG', 'JPEG'],
      ['1926_Ramesh.png', 'PNG'],
    ]) {
      const r = parseBulkFileName(name);
      expect('format' in r && r.format)
        .withContext(name)
        .toBe(format);
    }
  });

  it('rejects other file types', () => {
    for (const bad of ['1926_Ramesh.gif', '1926_Ramesh.constructor']) {
      expect('error' in parseBulkFileName(bad))
        .withContext(bad)
        .toBeTrue();
    }
  });

  it('rejects names without the token_name shape', () => {
    for (const bad of [
      'Ramesh.dcm',
      'A12_Ramesh.dcm',
      '_Ramesh.dcm',
      '1926Ramesh.dcm',
      '1926_.dcm',
      '1926_   .dcm',
      '.dcm',
    ]) {
      expect('error' in parseBulkFileName(bad))
        .withContext(bad)
        .toBeTrue();
    }
  });
});
