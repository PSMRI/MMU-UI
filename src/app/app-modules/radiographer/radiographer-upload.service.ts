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
 * X-ray upload: POST {MMU API}clinicalDocument/upload (multipart).
 *
 * Form fields: files (repeated), beneficiaryID, vanID, createdBy,
 * documentType=XRAY_CHEST, bodyPart, clinicalNotes. The backend converts
 * JPEG / PNG to DICOM and answers per file:
 *   { statusCode: 200, data: { succeeded, failed,
 *       files: [{ status: 'SUCCESS' | 'FAILED', originalFileName, error? }] } }
 * or, when the whole request is rejected:
 *   { statusCode: 5000, errorMessage: 'Beneficiary not found: …' }
 *
 * Not retried automatically: every call creates a new study on the server.
 */
import { Injectable } from '@angular/core';
import {
  HttpClient,
  HttpErrorResponse,
  HttpEvent,
  HttpEventType,
  HttpRequest,
} from '@angular/common/http';
import { Observable, catchError, filter, map, of } from 'rxjs';
import { SessionStorageService } from 'Common-UI/v2/registrar/services/session-storage.service';
import { environment } from 'src/environments/environment';
import {
  XrayFileResult,
  XrayUploadEvent,
  XrayUploadRequest,
  XrayUploadResult,
} from './radiographer.models';

interface ApiFileResult {
  status: 'SUCCESS' | 'FAILED';
  originalFileName: string;
  error?: string;
  convertedToDicom?: boolean;
}

interface ApiUploadResponse {
  statusCode: number;
  errorMessage?: string;
  data?: {
    succeeded: number;
    failed: number;
    files: ApiFileResult[];
  } | null;
}

@Injectable({ providedIn: 'root' })
export class RadiographerUploadService {
  constructor(
    private http: HttpClient,
    private storage: SessionStorageService
  ) {}

  upload(req: XrayUploadRequest): Observable<XrayUploadEvent> {
    const form = new FormData();
    req.files.forEach(f => {
      form.append('files', f.file, f.fileName);
    });
    form.append('beneficiaryID', req.beneficiaryID);
    form.append('vanID', String(this.vanID() ?? ''));
    form.append('createdBy', this.storage.getItem('userName') ?? '');
    form.append('documentType', 'XRAY_CHEST');
    form.append('bodyPart', req.bodyPart);
    form.append('clinicalNotes', req.clinicalNotes);

    const httpReq = new HttpRequest<FormData>(
      'POST',
      environment.clinicalDocumentUploadUrl,
      form,
      { reportProgress: true }
    );

    return this.http.request<ApiUploadResponse>(httpReq).pipe(
      filter(
        (e: HttpEvent<ApiUploadResponse>) =>
          e.type === HttpEventType.UploadProgress ||
          e.type === HttpEventType.Response
      ),
      map((e): XrayUploadEvent => {
        if (e.type === HttpEventType.UploadProgress) {
          const percent = e.total ? Math.round((100 * e.loaded) / e.total) : 0;
          return { type: 'progress', percent };
        }
        const body = (e as { body: ApiUploadResponse | null }).body;
        return { type: 'result', result: this.toResult(body, req) };
      }),
      catchError((err: HttpErrorResponse) =>
        of<XrayUploadEvent>({
          type: 'result',
          result: this.failure(
            err.status === 401
              ? 'Your session has expired or the request was rejected. Log in again and retry.'
              : 'Could not reach the server. Check the connection and try again.'
          ),
        })
      )
    );
  }

  private toResult(
    body: ApiUploadResponse | null,
    req: XrayUploadRequest
  ): XrayUploadResult {
    if (!body || body.statusCode !== 200 || !body.data) {
      return this.failure(body?.errorMessage || 'Upload failed.');
    }
    const apiFiles = body.data.files ?? [];
    const sent = req.files;
    const fileResults: Record<number, XrayFileResult> = {};
    sent.forEach((f, i) => {
      // The API answers in upload order; fall back to matching by name.
      const r =
        apiFiles.length === sent.length
          ? apiFiles[i]
          : apiFiles.find(a => a.originalFileName === f.fileName);
      fileResults[f.id] = r
        ? {
            ok: r.status === 'SUCCESS',
            error: r.error,
            convertedToDicom: r.convertedToDicom,
          }
        : { ok: false, error: 'No result returned for this file.' };
    });
    return {
      ok: true,
      message: body.errorMessage || 'Success',
      succeeded: body.data.succeeded,
      failed: body.data.failed,
      fileResults,
    };
  }

  private failure(message: string): XrayUploadResult {
    return { ok: false, message, succeeded: 0, failed: 0, fileResults: {} };
  }

  private vanID(): number | null {
    try {
      const line = JSON.parse(
        this.storage.getItem('serviceLineDetails') || '{}'
      );
      return line?.vanID ?? null;
    } catch {
      return null;
    }
  }
}
