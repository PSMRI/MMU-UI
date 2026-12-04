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
 * X-ray upload for one beneficiary.
 * Clinical Specialist Module – Remote X-ray Review, §8.3 (FR-18 … FR-22).
 * Uploads via RadiographerUploadService (clinicalDocument/upload).
 *
 * The beneficiary comes from the worklist row (route param). Accepts DICOM,
 * JPEG, PNG and PDF; JPEG / PNG are converted to DICOM in the browser (see
 * dicom/image-to-dicom.ts) using * the beneficiary's details. The backend answers per file;
 * success shows a popup and returns to the worklist, failure shows a popup
 * and puts the errors under the matching fields.
 */
import { Component, OnDestroy, OnInit } from '@angular/core';
import { NgClass, NgFor, NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideArrowLeft,
  lucideCircleAlert,
  lucideCircleCheck,
  lucideFileImage,
  lucideFileText,
  lucideUpload,
  lucideUserRound,
  lucideX,
} from '@ng-icons/lucide';
import { cardImports } from 'Common-UI/v2/ui/card';
import { ZardButtonComponent } from 'Common-UI/v2/ui/button';
import { ZardInputDirective } from 'Common-UI/v2/ui/input';
import { ZardFormImports } from 'Common-UI/v2/ui/form';
import { ZardSelectImports } from 'Common-UI/v2/ui/select';
import { ZardDialogService } from 'Common-UI/v2/ui/dialog';
import { ZardSkeletonComponent } from 'Common-UI/v2/ui/skeleton';
import { AppHeaderComponent } from '../../core/components/app-header/app-header.component';
import { RadiographerUploadService } from '../radiographer-upload.service';
import {
  dicomSex,
  imageFileToDicom,
  newStudyUids,
} from '../dicom/image-to-dicom';
import { RadiographerBeneficiaryService } from '../radiographer-beneficiary.service';
import {
  RadiographerBeneficiary,
  XrayUploadEvent,
  XrayUploadResult,
} from '../radiographer.models';

type FileFormat = 'DICOM' | 'JPEG' | 'PNG' | 'PDF' | 'Unsupported';
type FileStatus =
  | 'ready'
  | 'converting'
  | 'uploading'
  | 'uploaded'
  | 'failed'
  | 'invalid';

interface QueuedFile {
  id: number;
  fileName: string;
  sizeMb: number;
  format: FileFormat;
  status: FileStatus;
  progress: number;
  /** The browser File to send. */
  file: File;
  error?: string;
  /** DICOM made in the browser from a JPEG / PNG for the current attempt. */
  dicomFile?: File;
}

const EXTENSION_FORMATS: Record<string, FileFormat> = {
  dcm: 'DICOM',
  dicom: 'DICOM',
  jpg: 'JPEG',
  jpeg: 'JPEG',
  png: 'PNG',
  pdf: 'PDF',
};
const MAX_FILE_MB = 50;

@Component({
  selector: 'app-radiographer-upload',
  standalone: true,
  templateUrl: './radiographer-upload.component.html',
  imports: [
    NgIf,
    NgFor,
    NgClass,
    FormsModule,
    RouterLink,
    NgIcon,
    AppHeaderComponent,
    ZardButtonComponent,
    ZardInputDirective,
    ZardSkeletonComponent,
    ...ZardFormImports,
    ...ZardSelectImports,
    ...cardImports,
  ],
  viewProviders: [
    provideIcons({
      lucideArrowLeft,
      lucideCircleAlert,
      lucideCircleCheck,
      lucideFileImage,
      lucideFileText,
      lucideUpload,
      lucideUserRound,
      lucideX,
    }),
  ],
})
export class RadiographerUploadComponent implements OnInit, OnDestroy {
  readonly maxFileMb = MAX_FILE_MB;
  readonly acceptAttr = Object.keys(EXTENSION_FORMATS)
    .map(e => '.' + e)
    .join(',');
  readonly views = [
    'Chest PA',
    'Chest AP',
    'Chest Lateral',
    'Spine',
    'Abdomen',
    'Extremity',
    'Other',
  ];

  beneficiary: RadiographerBeneficiary | null = null;
  loadingBeneficiary = true;
  beneficiaryLoadFailed = false;
  view = 'Chest PA';
  clinicalNotes = '';
  files: QueuedFile[] = [];
  isSubmitting = false;
  /** Error shown under the X-ray files field after a failed upload. */
  filesError: string | null = null;

  private nextId = 1;
  private sub?: Subscription;
  /** Set on leave, so a submit still converting images stops before sending. */
  private destroyed = false;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private uploadService: RadiographerUploadService,
    private beneficiaryService: RadiographerBeneficiaryService,
    private dialog: ZardDialogService
  ) {}

  ngOnInit(): void {
    this.loadBeneficiary();
  }

  loadBeneficiary(): void {
    const id = this.route.snapshot.paramMap.get('beneficiaryID') ?? '';
    this.loadingBeneficiary = true;
    this.beneficiaryLoadFailed = false;
    this.beneficiaryService.getBeneficiary(id).subscribe({
      next: b => {
        this.beneficiary = b;
        this.loadingBeneficiary = false;
      },
      error: () => {
        this.beneficiary = null;
        this.beneficiaryLoadFailed = true;
        this.loadingBeneficiary = false;
      },
    });
  }

  get hasInvalidFiles(): boolean {
    return this.files.some(f => f.status === 'invalid');
  }

  get canSubmit(): boolean {
    return (
      !!this.beneficiary &&
      !!this.view &&
      this.files.some(f => f.status === 'ready' || f.status === 'failed') &&
      !this.hasInvalidFiles &&
      !this.isSubmitting
    );
  }

  formatLabel(f: QueuedFile): string {
    switch (f.format) {
      case 'JPEG':
      case 'PNG':
        return `${f.format} → converted to DICOM before upload`;
      case 'Unsupported':
        return 'Unsupported format';
      default:
        return f.format;
    }
  }

  // ── File intake + client-side checks (FR-20) ──
  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    Array.from(input.files ?? []).forEach(f => this.addFile(f));
    input.value = '';
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    if (this.isSubmitting) return;
    Array.from(event.dataTransfer?.files ?? []).forEach(f => this.addFile(f));
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
  }

  private addFile(file: File): void {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const format = EXTENSION_FORMATS[ext] ?? 'Unsupported';
    const sizeMb = file.size / (1024 * 1024);
    const queued: QueuedFile = {
      id: this.nextId++,
      fileName: file.name,
      sizeMb: Math.round(sizeMb * 10) / 10,
      format,
      status: 'ready',
      progress: 0,
      file,
    };

    if (format === 'Unsupported') {
      queued.status = 'invalid';
      queued.error = 'Unsupported file type. Use DICOM, JPEG, PNG or PDF.';
    } else if (sizeMb > MAX_FILE_MB) {
      queued.status = 'invalid';
      queued.error = `File is larger than ${MAX_FILE_MB} MB.`;
    }

    this.files = [...this.files, queued];
    this.filesError = null;
  }

  removeFile(file: QueuedFile): void {
    this.files = this.files.filter(f => f.id !== file.id);
    if (!this.files.some(f => f.status === 'failed')) this.filesError = null;
  }

  // ── Submit → backend response ──
  async submit(): Promise<void> {
    if (!this.canSubmit || !this.beneficiary) return;
    const beneficiary = this.beneficiary;
    // One view for every converted image and the request, even if changed mid-submit.
    const view = this.view;
    this.isSubmitting = true;
    this.filesError = null;
    // Files already uploaded in an earlier, partly failed attempt are not resent.
    const toSend = this.files.filter(
      f => f.status === 'ready' || f.status === 'failed'
    );
    toSend.forEach(f => {
      f.progress = 0;
      f.error = undefined;
    });

    // JPEG / PNG → DICOM with the beneficiary's details. One study per upload.
    const uids = newStudyUids();
    const now = new Date();
    let conversionFailed = false;
    for (const [index, f] of toSend.entries()) {
      if (this.destroyed) return;
      if (f.format !== 'JPEG' && f.format !== 'PNG') continue;
      f.status = 'converting';
      try {
        f.dicomFile = await imageFileToDicom(f.file, {
          patient: {
            id: beneficiary.beneficiaryID,
            name: beneficiary.benName,
            birthDate: beneficiary.dob,
            sex: dicomSex(beneficiary.genderName),
          },
          view,
          ...uids,
          instanceNumber: index + 1,
          date: now,
        });
        f.status = 'ready';
      } catch (err) {
        conversionFailed = true;
        f.status = 'failed';
        f.error = `Could not convert to DICOM: ${
          err instanceof Error ? err.message : 'unknown error'
        }`;
      }
    }
    // The user left the page while images were converting: send nothing.
    if (this.destroyed) return;
    if (conversionFailed) {
      toSend.forEach(f => {
        if (f.status === 'converting') f.status = 'ready';
      });
      this.isSubmitting = false;
      this.filesError =
        'Remove or replace the files marked in red, then upload again.';
      this.showDialog(
        'Upload failed',
        'error',
        'Some images could not be converted to DICOM. Nothing was uploaded.'
      );
      return;
    }

    toSend.forEach(f => (f.status = 'uploading'));
    this.sub = this.uploadService
      .upload({
        beneficiaryID: beneficiary.beneficiaryID,
        bodyPart: view,
        clinicalNotes: this.clinicalNotes,
        files: toSend.map(f => ({
          id: f.id,
          fileName: (f.dicomFile ?? f.file).name,
          file: f.dicomFile ?? f.file,
        })),
      })
      .subscribe((event: XrayUploadEvent) => {
        if (event.type === 'progress') {
          // One request carries all files, so they share its progress.
          toSend.forEach(f => (f.progress = event.percent));
        } else {
          this.handleResult(event.result, toSend);
        }
      });
  }

  private handleResult(result: XrayUploadResult, sent: QueuedFile[]): void {
    this.isSubmitting = false;

    // Whole request rejected (e.g. beneficiary not found, session expired).
    if (!result.ok) {
      sent.forEach(f => {
        f.status = 'ready';
        f.progress = 0;
      });
      this.showDialog('Upload failed', 'error', result.message);
      return;
    }

    sent.forEach(f => {
      const r = result.fileResults[f.id];
      f.progress = 0;
      if (r?.ok) {
        f.status = 'uploaded';
      } else {
        f.status = 'failed';
        f.error = r?.error || 'Upload failed for this file.';
      }
    });

    if (result.failed === 0 && sent.every(f => f.status === 'uploaded')) {
      this.showDialog(
        'Upload successful',
        'success',
        `${result.succeeded} file(s) uploaded for beneficiary ${this.beneficiary?.beneficiaryID}.`
      )
        .afterClosed()
        .subscribe(() => this.router.navigate(['/radiographer/worklist']));
      return;
    }

    this.filesError =
      'Remove or replace the files marked in red, then upload again.';
    this.showDialog(
      'Upload failed',
      'error',
      result.succeeded
        ? `${result.failed} of ${result.succeeded + result.failed} files failed. The other files were uploaded.`
        : 'The files could not be uploaded. See the errors below each file.'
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
