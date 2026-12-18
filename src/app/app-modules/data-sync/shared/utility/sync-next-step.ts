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
import { SyncAttentionRow } from '../model/sync.models';

const RETRY =
  'It is tried again on the next sync. If it is still here tomorrow, share this list with the administrator.';

/** A reason that starts with one of these texts, and what the operator should do about it. */
const STEPS: Array<{ starts: string[]; step: string }> = [
  {
    starts: ['File not readable on this laptop'],
    step: 'The file on this laptop is missing or damaged and cannot be sent as it is. Share this list with the administrator.',
  },
  {
    starts: ['Linked '],
    step: 'It goes up after the record it belongs to. Run the sync again; if it stays here, share this list with the administrator.',
  },
  {
    starts: ['Central row conflict'],
    step: 'The central server already holds a different record for this one. Share this list with the administrator.',
  },
  {
    starts: [
      'Insert failed',
      'Update failed',
      'Record check failed',
      'Lookup by business key failed',
    ],
    step: 'The central server could not save it. Share this list with the administrator.',
  },
  {
    starts: [
      'Central server error',
      'The central server did not',
      'The central server sent an answer',
    ],
    step: 'The central server did not answer properly. It is tried again on the next sync; nothing to do now.',
  },
];

/** The recommended next step for records or documents that did not go through. */
export function nextStep(row: Pick<SyncAttentionRow, 'reason'>): string {
  const reason = (row.reason ?? '').trim().toLowerCase();
  if (!reason) {
    return RETRY;
  }
  const known = STEPS.find(s =>
    s.starts.some(start => reason.startsWith(start.toLowerCase()))
  );
  return known ? known.step : RETRY;
}
