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
 * Bulk X-ray upload for several camp patients in one request
 * (clinicalDocument/bulkUpload). The patient for each file comes from its
 * name — `<TOKEN>_<NAME>.dcm|.pdf|.jpg|.jpeg|.png` (see bulk-file-name.ts) — and files
 * with the same token are sent together as one item. Each patient row gets
 * its own result; uploaded rows are locked, failed rows can be retried.
 *
 * JPEG / PNG are converted to DICOM in the browser (dicom/image-to-dicom.ts),
 * one study per patient. The beneficiary is only known to the server (from
 * the token), so the DICOM patient module uses the token as Patient ID and
 * the name from the file name.
 */
import { Component, OnDestroy } from '@angular/core';
import { NgClass, NgFor, NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCircleAlert,
  lucideFileImage,
  lucideFileText,
  lucideTrash2,
  lucideUpload,
  lucideX,
} from '@ng-icons/lucide';
import { cardImports } from 'Common-UI/v2/ui/card';
import { ZardBadgeComponent } from 'Common-UI/v2/ui/badge';
import { ZardButtonComponent } from 'Common-UI/v2/ui/button';
import { ZardDialogService } from 'Common-UI/v2/ui/dialog';
import { ZardFormImports } from 'Common-UI/v2/ui/form';
import { ZardSelectImports } from 'Common-UI/v2/ui/select';
import { ZardTableImports } from 'Common-UI/v2/ui/table';
import { AppHeaderComponent } from '../../core/components/app-header/app-header.component';
import { RadiographerUploadService } from '../radiographer-upload.service';
import {
  XRAY_VIEWS,
  XrayBulkUploadEvent,
  XrayBulkUploadItem,
  XrayBulkUploadResult,
} from '../radiographer.models';
import { RadiographerTabsComponent } from './radiographer-tabs.component';
import { imageFileToDicom, newStudyUids } from '../dicom/image-to-dicom';
import {
  BULK_FILE_EXTENSIONS,
  BULK_FILE_NAME_EXAMPLE,
  BulkFileFormat,
  parseBulkFileName,
} from './bulk-file-name';

const MAX_FILE_MB = 50;

type FileStatus = 'ready' | 'uploaded' | 'failed';
type PatientStatus =
  | 'ready'
  | 'converting'
  | 'uploading'
  | 'uploaded'
  | 'failed';

interface BulkFile {
  id: number;
  fileName: string;
  sizeMb: number;
  format: BulkFileFormat;
  file: File;
  status: FileStatus;
  error?: string;
}

/** Formats converted to DICOM in the browser before upload. */
const IMAGE_FORMATS = new Set<BulkFileFormat>(['JPEG', 'PNG']);

/** All files for one camp token. */
interface PatientRow {
  tokenId: string;
  /** Every distinct name the files give for this token (should be one). */
  names: string[];
  bodyPart: string;
  files: BulkFile[];
  status: PatientStatus;
  error?: string;
  beneficiaryID?: string;
  orderStatus?: string;
}

/** A file not added to any row, with the reason. */
interface RejectedFile {
  id: number;
  fileName: string;
  error: string;
}

/** Adds a patient name to the row unless it is already there (ignoring case and spacing). */
function addName(row: PatientRow, name: string): void {
  const key = (n: string) => n.toLowerCase().replace(/\s+/g, ' ');
  if (!row.names.some(n => key(n) === key(name))) row.names.push(name);
}

@Component({
  selector: 'app-radiographer-bulk-upload',
  standalone: true,
  templateUrl: './radiographer-bulk-upload.component.html',
  imports: [
    NgIf,
    NgFor,
    NgClass,
    FormsModule,
    NgIcon,
    AppHeaderComponent,
    RadiographerTabsComponent,
    ZardBadgeComponent,
    ZardButtonComponent,
    ...ZardFormImports,
    ...ZardSelectImports,
    ...ZardTableImports,
    ...cardImports,
  ],
  viewProviders: [
    provideIcons({
      lucideCircleAlert,
      lucideFileImage,
      lucideFileText,
      lucideTrash2,
      lucideUpload,
      lucideX,
    }),
  ],
})
export class RadiographerBulkUploadComponent implements OnDestroy {
  readonly maxFileMb = MAX_FILE_MB;
  readonly fileNameExample = BULK_FILE_NAME_EXAMPLE;
  readonly acceptAttr = [...BULK_FILE_EXTENSIONS.keys()]
    .map(e => '.' + e)
    .join(',');
  readonly views = XRAY_VIEWS;

  patients: PatientRow[] = [];
  rejected: RejectedFile[] = [];
  isSubmitting = false;
  progress = 0;

  private nextId = 1;
  private sub?: Subscription;
  /** Set on leave, so a submit still converting images stops before sending. */
  private destroyed = false;

  constructor(
    private readonly uploadService: RadiographerUploadService,
    private readonly dialog: ZardDialogService
  ) {}

  // ── Derived state ──
  get pendingPatients(): PatientRow[] {
    return this.patients.filter(
      p => p.status === 'ready' || p.status === 'failed'
    );
  }

  get pendingFileCount(): number {
    return this.pendingPatients.reduce(
      (n, p) => n + p.files.filter(f => f.status !== 'uploaded').length,
      0
    );
  }

  get hasUploaded(): boolean {
    return this.patients.some(p => p.status === 'uploaded');
  }

  get blockingMessage(): string | null {
    if (this.rejected.length) {
      return 'Remove the files marked in red to continue.';
    }
    if (this.pendingPatients.some(p => p.names.length > 1)) {
      return 'Some tokens have files with different patient names. Fix the file names to continue.';
    }
    return null;
  }

  get canSubmit(): boolean {
    return (
      !this.isSubmitting &&
      !this.blockingMessage &&
      this.pendingFileCount > 0 &&
      this.pendingPatients.every(p => !!p.bodyPart)
    );
  }

  isLocked(p: PatientRow): boolean {
    return this.isSubmitting || p.status === 'uploaded';
  }

  statusBadge(p: PatientRow): {
    label: string;
    type: 'outline' | 'secondary' | 'success' | 'destructive';
  } {
    switch (p.status) {
      case 'converting':
        return { label: 'Converting to DICOM', type: 'secondary' };
      case 'uploading':
        return { label: 'Uploading', type: 'secondary' };
      case 'uploaded':
        return { label: 'Uploaded', type: 'success' };
      case 'failed':
        return { label: 'Failed', type: 'destructive' };
      default:
        return { label: 'Ready', type: 'outline' };
    }
  }

  isImage(f: BulkFile): boolean {
    return IMAGE_FORMATS.has(f.format);
  }

  isExpired(p: PatientRow): boolean {
    return p.orderStatus?.toUpperCase() === 'EXPIRED';
  }

  // ── File intake ──
  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.addFiles(Array.from(input.files ?? []));
    input.value = '';
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    if (this.isSubmitting) return;
    this.addFiles(Array.from(event.dataTransfer?.files ?? []));
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
  }

  private addFiles(files: File[]): void {
    files.forEach(f => this.addFile(f));
    // Keep rows in token order so the list matches the camp register.
    this.patients = [...this.patients].sort(
      (a, b) => Number(a.tokenId) - Number(b.tokenId)
    );
  }

  private addFile(file: File): void {
    const reject = (error: string): void => {
      this.rejected.push({ id: this.nextId++, fileName: file.name, error });
    };

    const parsed = parseBulkFileName(file.name);
    if ('error' in parsed) return reject(parsed.error);

    const sizeMb = file.size / (1024 * 1024);
    if (sizeMb > MAX_FILE_MB) {
      return reject(`File is larger than ${MAX_FILE_MB} MB.`);
    }

    let row = this.patients.find(p => p.tokenId === parsed.tokenId);
    if (row?.status === 'uploaded') {
      return reject(
        `Token ${parsed.tokenId} was already uploaded. Use Clear uploaded to start a new batch.`
      );
    }
    if (row?.files.some(f => f.fileName === file.name)) {
      return reject('This file is already in the list.');
    }

    if (!row) {
      row = {
        tokenId: parsed.tokenId,
        names: [],
        bodyPart: XRAY_VIEWS[0],
        files: [],
        status: 'ready',
      };
      this.patients.push(row);
    }
    addName(row, parsed.name);

    row.files.push({
      id: this.nextId++,
      fileName: file.name,
      sizeMb: Math.round(sizeMb * 10) / 10,
      format: parsed.format,
      file,
      status: 'ready',
    });
  }

  removeFile(row: PatientRow, file: BulkFile): void {
    row.files = row.files.filter(f => f.id !== file.id);
    if (!row.files.length) {
      this.removePatient(row);
      return;
    }
    // Recompute names from the remaining files.
    row.names = [];
    row.files.forEach(f => {
      const parsed = parseBulkFileName(f.fileName);
      if ('name' in parsed) addName(row, parsed.name);
    });
    // Removing the last failed file settles a failed row: uploaded when
    // everything left went through, otherwise ready to send the rest.
    if (
      row.status === 'failed' &&
      !row.files.some(f => f.status === 'failed')
    ) {
      row.error = undefined;
      row.status = row.files.every(f => f.status === 'uploaded')
        ? 'uploaded'
        : 'ready';
    }
  }

  removePatient(row: PatientRow): void {
    this.patients = this.patients.filter(p => p !== row);
  }

  removeRejected(r: RejectedFile): void {
    this.rejected = this.rejected.filter(x => x.id !== r.id);
  }

  clearRejected(): void {
    this.rejected = [];
  }

  clearUploaded(): void {
    this.patients = this.patients.filter(p => p.status !== 'uploaded');
  }

  clearAll(): void {
    this.patients = [];
    this.rejected = [];
  }

  // ── Submit → backend response ──
  async submit(): Promise<void> {
    if (!this.canSubmit) return;
    const sent = this.pendingPatients;
    // Files already uploaded in an earlier, partly failed attempt are not resent.
    const toSend = (p: PatientRow) =>
      p.files.filter(f => f.status !== 'uploaded');
    sent.forEach(p => {
      p.status = 'converting';
      p.error = undefined;
      toSend(p).forEach(f => (f.error = undefined));
    });
    this.isSubmitting = true;
    this.progress = 0;

    const { converted, failed } = await this.convertImages(sent, toSend);
    // The user left the page while images were converting: send nothing.
    if (this.destroyed) return;
    if (failed) {
      sent.forEach(p => {
        p.status = p.files.some(f => f.status === 'failed')
          ? 'failed'
          : 'ready';
      });
      this.isSubmitting = false;
      this.showDialog(
        'Upload failed',
        'error',
        'Some images could not be converted to DICOM. Nothing was uploaded. Remove or replace the files marked in red, then upload again.'
      );
      return;
    }

    const items: XrayBulkUploadItem[] = sent.map(p => ({
      tokenId: p.tokenId,
      bodyPart: p.bodyPart,
      files: toSend(p).map(f => {
        const file = converted.get(f.id) ?? f.file;
        return { id: f.id, fileName: file.name, file };
      }),
    }));
    sent.forEach(p => (p.status = 'uploading'));

    this.sub = this.uploadService
      .bulkUpload(items)
      .subscribe((event: XrayBulkUploadEvent) => {
        if (event.type === 'progress') {
          this.progress = event.percent;
        } else {
          this.handleResult(event.result, sent);
        }
      });
  }

  /**
   * JPEG / PNG → DICOM, one study per patient, made fresh each attempt so it
   * carries the view selected now. Files that fail are marked on the row.
   * Converted one at a time on purpose, to keep memory low on camp laptops.
   */
  private async convertImages(
    sent: PatientRow[],
    toSend: (p: PatientRow) => BulkFile[]
  ): Promise<{ converted: Map<number, File>; failed: boolean }> {
    const converted = new Map<number, File>();
    const date = new Date();
    let failed = false;
    for (const p of sent) {
      const images = toSend(p).filter(f => this.isImage(f));
      const uids = newStudyUids();
      for (const [index, f] of images.entries()) {
        if (this.destroyed) return { converted, failed };
        try {
          converted.set(
            f.id,
            await imageFileToDicom(f.file, {
              patient: { id: p.tokenId, name: p.names[0] },
              view: p.bodyPart,
              ...uids,
              instanceNumber: index + 1,
              date,
            })
          );
        } catch (err) {
          failed = true;
          f.status = 'failed';
          f.error = `Could not convert to DICOM: ${
            err instanceof Error ? err.message : 'unknown error'
          }`;
        }
      }
    }
    return { converted, failed };
  }

  private handleResult(result: XrayBulkUploadResult, sent: PatientRow[]): void {
    this.isSubmitting = false;
    this.progress = 0;

    // Whole request rejected (session expired, server down, bad request).
    if (!result.ok) {
      sent.forEach(p => (p.status = 'ready'));
      this.showDialog('Upload failed', 'error', result.message);
      return;
    }

    sent.forEach(p => {
      const r = result.items[p.tokenId];
      p.beneficiaryID = r?.beneficiaryID ?? p.beneficiaryID;
      p.orderStatus = r?.orderStatus ?? p.orderStatus;
      p.files.forEach(f => {
        if (f.status === 'uploaded') return;
        const fr = r?.fileResults[f.id];
        if (fr?.ok) {
          f.status = 'uploaded';
        } else {
          f.status = 'failed';
          f.error = fr?.error || 'Upload failed for this file.';
        }
      });
      if (p.files.every(f => f.status === 'uploaded')) {
        p.status = 'uploaded';
      } else {
        p.status = 'failed';
        p.error = r?.error;
      }
    });

    const uploaded = sent.filter(p => p.status === 'uploaded');
    const failed = sent.filter(p => p.status === 'failed');
    const expired = sent.filter(p => this.isExpired(p));
    const expiredNote = expired.length
      ? ` The X-ray order has expired for token(s) ${expired
          .map(p => p.tokenId)
          .join(', ')}.`
      : '';

    if (!failed.length) {
      this.showDialog(
        'Upload successful',
        'success',
        `X-rays uploaded for ${uploaded.length} patient(s).${expiredNote}`
      );
      return;
    }
    this.showDialog(
      'Upload failed',
      'error',
      (uploaded.length
        ? `${failed.length} of ${sent.length} patients failed. The others were uploaded.`
        : 'The X-rays could not be uploaded. See the errors in each row.') +
        expiredNote
    );
  }

  private showDialog(
    title: string,
    status: 'success' | 'error',
    message: string
  ) {
    return this.dialog.create({
      zTitle: title,
      zStatus: status,
      zContent: message,
      zOkText: 'OK',
      zCancelText: null,
      zClosable: false,
      zMaskClosable: false,
      zWidth: '420px',
    });
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.sub?.unsubscribe();
  }
}
