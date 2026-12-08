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
  it('reads token, name and age from a DICOM name', () => {
    expect(parseBulkFileName('1926_Ramesh Kumar+45.dcm')).toEqual({
      tokenId: '1926',
      name: 'Ramesh Kumar',
      format: 'DICOM',
    });
  });

  it('accepts PDF, upper-case extensions and underscores in the name', () => {
    expect(parseBulkFileName('7_Anita_Devi+32.PDF')).toEqual({
      tokenId: '7',
      name: 'Anita_Devi',
      format: 'PDF',
    });
  });

  it('treats leading zeros as the same token', () => {
    const r = parseBulkFileName('01926_Ramesh+45.dcm');
    expect('tokenId' in r && r.tokenId).toBe('1926');
  });

  it('accepts JPEG and PNG images', () => {
    for (const [name, format] of [
      ['1926_Ramesh+45.jpg', 'JPEG'],
      ['1926_Ramesh+45.JPEG', 'JPEG'],
      ['1926_Ramesh+45.png', 'PNG'],
    ]) {
      const r = parseBulkFileName(name);
      expect('format' in r && r.format)
        .withContext(name)
        .toBe(format);
    }
  });

  it('rejects other file types', () => {
    for (const bad of ['1926_Ramesh+45.gif', '1926_Ramesh+45.constructor']) {
      expect('error' in parseBulkFileName(bad))
        .withContext(bad)
        .toBeTrue();
    }
  });

  it('rejects names without the token_name+age shape', () => {
    for (const bad of [
      'Ramesh+45.dcm',
      'A12_Ramesh+45.dcm',
      '1926_Ramesh.dcm',
      '1926_+45.dcm',
      '1926_Ramesh+.dcm',
      '.dcm',
    ]) {
      expect('error' in parseBulkFileName(bad))
        .withContext(bad)
        .toBeTrue();
    }
  });
});
