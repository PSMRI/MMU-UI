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
 * X-ray uploads (multipart):
 *
 * POST {MMU API}clinicalDocument/upload — one beneficiary.
 *   Form fields: files (repeated), beneficiaryID, vanID, createdBy,
 *   documentType=XRAY_CHEST, bodyPart, clinicalNotes. Answers per file:
 *     { statusCode: 200, data: { succeeded, failed,
 *         files: [{ status: 'SUCCESS' | 'FAILED', originalFileName, error? }] } }
 *
 * POST {MMU API}clinicalDocument/bulkUpload — several patients by camp token.
 *   Form fields: uploads[i].tokenId, uploads[i].documentType,
 *   uploads[i].bodyPart, uploads[i].files (repeated), vanID, createdBy.
 *   Answers per item, then per file:
 *     { statusCode: 200, data: { succeeded, failed, results: [{ index,
 *         tokenId, beneficiaryID, orderStatus, succeeded, failed,
 *         files: [{ status, originalFileName, error? }] }] } }
 *
 * Either may reject the whole request:
 *   { statusCode: 5000, errorMessage: 'Beneficiary not found: …' }
 *
 * Not retried automatically: every call creates new studies on the server.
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
  XrayBulkItemResult,
  XrayBulkUploadEvent,
  XrayBulkUploadItem,
  XrayBulkUploadResult,
  XrayFileResult,
  XrayUploadEvent,
  XrayUploadFile,
  XrayUploadRequest,
  XrayUploadResult,
} from './radiographer.models';

const DOCUMENT_TYPE = 'XRAY_CHEST';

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

interface ApiBulkItemResult {
  index: number;
  tokenId?: number | string;
  beneficiaryID?: number | string;
  orderStatus?: string;
  succeeded?: number;
  failed?: number;
  error?: string;
  errorMessage?: string;
  files?: ApiFileResult[];
}

interface ApiBulkUploadResponse {
  statusCode: number;
  errorMessage?: string;
  data?: {
    succeeded: number;
    failed: number;
    results: ApiBulkItemResult[];
  } | null;
}

type SendEvent<T> =
  | { type: 'progress'; percent: number }
  | { type: 'response'; body: T | null }
  | { type: 'error'; message: string };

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
    form.append('documentType', DOCUMENT_TYPE);
    form.append('bodyPart', req.bodyPart);
    form.append('clinicalNotes', req.clinicalNotes);

    return this.send<ApiUploadResponse>(
      environment.clinicalDocumentUploadUrl,
      form
    ).pipe(
      map((e): XrayUploadEvent => {
        if (e.type === 'progress') return e;
        return {
          type: 'result',
          result:
            e.type === 'error'
              ? this.failure(e.message)
              : this.toResult(e.body, req),
        };
      })
    );
  }

  /** Uploads X-rays for several patients, each identified by camp token. */
  bulkUpload(items: XrayBulkUploadItem[]): Observable<XrayBulkUploadEvent> {
    const form = new FormData();
    items.forEach((item, i) => {
      form.append(`uploads[${i}].tokenId`, item.tokenId);
      form.append(`uploads[${i}].documentType`, DOCUMENT_TYPE);
      form.append(`uploads[${i}].bodyPart`, item.bodyPart);
      item.files.forEach(f => {
        form.append(`uploads[${i}].files`, f.file, f.fileName);
      });
    });
    form.append('vanID', String(this.vanID() ?? ''));
    form.append('createdBy', this.storage.getItem('userName') ?? '');

    return this.send<ApiBulkUploadResponse>(
      environment.clinicalDocumentBulkUploadUrl,
      form
    ).pipe(
      map((e): XrayBulkUploadEvent => {
        if (e.type === 'progress') return e;
        return {
          type: 'result',
          result:
            e.type === 'error'
              ? this.bulkFailure(e.message)
              : this.toBulkResult(e.body, items),
        };
      })
    );
  }

  /** POSTs the form with upload progress; transport errors become a message. */
  private send<T>(url: string, form: FormData): Observable<SendEvent<T>> {
    const httpReq = new HttpRequest<FormData>('POST', url, form, {
      reportProgress: true,
    });
    return this.http.request<T>(httpReq).pipe(
      filter(
        (e: HttpEvent<T>) =>
          e.type === HttpEventType.UploadProgress ||
          e.type === HttpEventType.Response
      ),
      map((e): SendEvent<T> => {
        if (e.type === HttpEventType.UploadProgress) {
          const percent = e.total ? Math.round((100 * e.loaded) / e.total) : 0;
          return { type: 'progress', percent };
        }
        return { type: 'response', body: (e as { body: T | null }).body };
      }),
      catchError((err: HttpErrorResponse) =>
        of<SendEvent<T>>({
          type: 'error',
          message:
            err.status === 401
              ? 'Your session has expired or the request was rejected. Log in again and retry.'
              : 'Could not reach the server. Check the connection and try again.',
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
    return {
      ok: true,
      message: body.errorMessage || 'Success',
      succeeded: body.data.succeeded,
      failed: body.data.failed,
      fileResults: this.matchFiles(req.files, body.data.files ?? []),
    };
  }

  private toBulkResult(
    body: ApiBulkUploadResponse | null,
    items: XrayBulkUploadItem[]
  ): XrayBulkUploadResult {
    if (!body || body.statusCode !== 200 || !body.data) {
      return this.bulkFailure(body?.errorMessage || 'Upload failed.');
    }
    const apiItems = body.data.results ?? [];
    const results: Record<string, XrayBulkItemResult> = {};
    items.forEach((item, i) => {
      // Items come back with the index they were sent at; fall back to token.
      const r =
        apiItems.find(a => a.index === i) ??
        apiItems.find(a => String(a.tokenId) === item.tokenId);
      if (!r) {
        results[item.tokenId] = {
          ok: false,
          error: 'No result returned for this token.',
          fileResults: {},
        };
        return;
      }
      const fileResults = this.matchFiles(item.files, r.files ?? []);
      const itemError = r.error || r.errorMessage;
      const allOk =
        !itemError &&
        item.files.length > 0 &&
        item.files.every(f => fileResults[f.id]?.ok);
      // An item-level error (e.g. unknown token) applies to every file in it.
      if (itemError) {
        item.files.forEach(f => {
          if (!fileResults[f.id]?.ok) {
            fileResults[f.id] = { ok: false, error: itemError };
          }
        });
      }
      results[item.tokenId] = {
        ok: allOk,
        error: itemError,
        beneficiaryID:
          r.beneficiaryID !== undefined && r.beneficiaryID !== null
            ? String(r.beneficiaryID)
            : undefined,
        orderStatus: r.orderStatus,
        fileResults,
      };
    });
    return {
      ok: true,
      message: body.errorMessage || 'Success',
      succeeded: body.data.succeeded,
      failed: body.data.failed,
      items: results,
    };
  }

  /** Pairs sent files with the server's per-file answers. */
  private matchFiles(
    sent: XrayUploadFile[],
    apiFiles: ApiFileResult[]
  ): Record<number, XrayFileResult> {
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
    return fileResults;
  }

  private failure(message: string): XrayUploadResult {
    return { ok: false, message, succeeded: 0, failed: 0, fileResults: {} };
  }

  private bulkFailure(message: string): XrayBulkUploadResult {
    return { ok: false, message, succeeded: 0, failed: 0, items: {} };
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
