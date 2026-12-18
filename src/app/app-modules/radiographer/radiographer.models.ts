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

/** View / body part choices for an X-ray upload. */
export const XRAY_VIEWS = [
  'Chest PA',
  'Chest AP',
  'Chest Lateral',
  'Spine',
  'Abdomen',
  'Extremity',
  'Other',
];

/** Row shown in the radiographer worklist (subset of getBeneficiaries fields). */
export interface RadiographerBeneficiary {
  beneficiaryRegID: string;
  beneficiaryID: string;
  benName: string;
  genderName: string;
  age: string;
  /** yyyy-mm-dd, used for the DICOM Patient Birth Date. */
  dob: string;
  villageName: string;
  preferredPhoneNum: string;
}

/** One file to upload. */
export interface XrayUploadFile {
  id: number;
  fileName: string;
  file: File;
}

export interface XrayUploadRequest {
  beneficiaryID: string;
  /** View / body part, e.g. "Chest PA" (API field `bodyPart`). */
  bodyPart: string;
  clinicalNotes: string;
  files: XrayUploadFile[];
}

export interface XrayFileResult {
  ok: boolean;
  error?: string;
  convertedToDicom?: boolean;
}

/**
 * Normalised result of POST clinicalDocument/upload.
 * `ok` is false when the whole request was rejected (e.g. beneficiary not
 * found); otherwise each file has its own result.
 */
export interface XrayUploadResult {
  ok: boolean;
  message: string;
  succeeded: number;
  failed: number;
  /** Keyed by XrayUploadFile.id. */
  fileResults: Record<number, XrayFileResult>;
}

export type XrayUploadEvent =
  | { type: 'progress'; percent: number }
  | { type: 'result'; result: XrayUploadResult };

/** One patient in a bulk upload, identified by the camp token (serial). */
export interface XrayBulkUploadItem {
  tokenId: string;
  /** View / body part, e.g. "Chest PA". */
  bodyPart: string;
  files: XrayUploadFile[];
}

/** Outcome for one patient of a bulk upload. */
export interface XrayBulkItemResult {
  /** At least one file reached the server and none failed. */
  ok: boolean;
  error?: string;
  beneficiaryID?: string;
  /** Imaging order status reported by the server, e.g. "EXPIRED". */
  orderStatus?: string;
  /** Keyed by XrayUploadFile.id. */
  fileResults: Record<number, XrayFileResult>;
}

/**
 * Normalised result of POST clinicalDocument/bulkUpload.
 * `ok` is false when the whole request was rejected; otherwise each item
 * (keyed by tokenId) has its own result.
 */
export interface XrayBulkUploadResult {
  ok: boolean;
  message: string;
  succeeded: number;
  failed: number;
  items: Record<string, XrayBulkItemResult>;
}

export type XrayBulkUploadEvent =
  | { type: 'progress'; percent: number }
  | { type: 'result'; result: XrayBulkUploadResult };
