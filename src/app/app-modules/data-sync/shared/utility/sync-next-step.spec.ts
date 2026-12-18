/*
 * AMRIT – Accessible Medical Records via Integrated Technologies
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
import { nextStep } from './sync-next-step';

describe('nextStep', () => {
  const step = (reason: string | null) => nextStep({ reason });

  it('says a file that cannot be read needs the administrator', () => {
    expect(step('File not readable on this laptop: decrypt failed')).toContain(
      'missing or damaged'
    );
  });

  it('says a record waiting for its linked record goes up after it', () => {
    expect(
      step('Linked t_benvisitdetail (van ID 12): not on central')
    ).toContain('after the record it belongs to');
  });

  it('sends a conflict and a save error to the administrator', () => {
    expect(step('Central row conflict: another beneficiary')).toContain(
      'already holds a different record'
    );
    expect(step('Insert failed (code: 1406)')).toContain('could not save it');
    expect(step('record check failed: timeout')).toContain('could not save it');
  });

  it('says nothing is to be done when the central server did not answer', () => {
    expect(step('Central server error 502')).toContain('nothing to do now');
    expect(step('The central server did not answer for 3 of 10')).toContain(
      'nothing to do now'
    );
  });

  it('falls back to retry and share for an unknown or missing reason', () => {
    expect(step('Something new')).toContain('tried again on the next sync');
    expect(step(null)).toContain('tried again on the next sync');
    expect(step('  ')).toContain('share this list');
  });
});
