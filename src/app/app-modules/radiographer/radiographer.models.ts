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
