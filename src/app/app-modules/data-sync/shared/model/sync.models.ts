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
export type SyncScope =
  | 'UPLOAD'
  | 'NIKSHAY_FAILED'
  | 'INVENTORY'
  | 'MASTERS'
  | 'DOWNSYNC';

export type SyncOutcome =
  | 'RUNNING'
  | 'SUCCESS'
  | 'PARTIAL'
  | 'FAILED'
  | 'INTERRUPTED'
  | 'CANCELLED';

export type SyncItemStatus =
  | 'PENDING'
  | 'RUNNING'
  | 'DONE'
  | 'PARTIAL'
  | 'FAILED'
  | 'SKIPPED';

export interface SyncTable {
  schema: string | null;
  table: string | null;
  status: SyncItemStatus;
  total: number;
  done: number;
  accepted: number;
  rejected: number;
  firstReason: string | null;
}

/** The documents, one group of uploaded tables, or one download. */
export interface SyncSection {
  step: string;
  name: string | null;
  status: SyncItemStatus;
  total: number;
  done: number;
  accepted: number;
  rejected: number;
  firstReason: string | null;
  /** when this section last sent something to central; absent from an older server */
  lastSentAt?: number | null;
  tables: SyncTable[];
}

export interface SyncRun {
  id: number;
  scope: SyncScope;
  trigger: 'MANUAL' | 'ONLINE' | 'SCHEDULE' | 'LOGIN';
  startedBy: string | null;
  startedAt: number;
  finishedAt: number;
  outcome: SyncOutcome;
  currentStep: string | null;
  message: string | null;
  total: number;
  done: number;
  rejected: number;
  sections?: SyncSection[];
}

export interface SyncStatus {
  connection: {
    enabled: boolean;
    state:
      | 'DISABLED'
      | 'NOT_CONNECTED'
      | 'CONNECTED'
      | 'RECONNECT_NEEDED'
      | 'PASSWORD_MISMATCH';
    user: string | null;
    lastError: string | null;
  };
  /** false on a central server, where nothing waits for upload; absent from an older server */
  van?: boolean;
  pending: { records: number; documents: number; needsAttention: number };
  auto?: {
    enabled: boolean;
    online: boolean | null;
    lastOnlineAt: number;
    nextCheckAt: number;
    waitingAfterFailure: boolean;
  };
  benId?: any;
  run: SyncRun | null;
  lastRun: SyncRun | null;
}

export interface SyncSummary {
  /** false on a central server; absent from an older server */
  van?: boolean;
  running: boolean;
  total?: number;
  done?: number;
  pendingRecords: number;
  pendingDocuments: number;
  needsAttention: number;
  connection: string;
  autoEnabled: boolean;
  online: boolean | null;
  lastOutcome: SyncOutcome | null;
  lastFinishedAt: number;
}

/** Records or documents that did not go through, for one table and reason. */
export interface SyncAttentionRow {
  tableName: string;
  reason: string | null;
  failedRows: number;
  lastTried: string | null;
}
