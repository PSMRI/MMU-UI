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
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import {
  HttpClientTestingModule,
  HttpTestingController,
} from '@angular/common/http/testing';
import { SessionStorageService } from 'Common-UI/v2/registrar/services/session-storage.service';
import { environment } from 'src/environments/environment';
import { SyncStatusService } from './sync-status.service';

describe('SyncStatusService', () => {
  let service: SyncStatusService;
  let http: HttpTestingController;
  let session: jasmine.SpyObj<SessionStorageService>;

  const envelope = (data: any) => ({ statusCode: 200, data });
  const idle = { run: null, lastRun: null };
  const running = { run: { id: 7, outcome: 'RUNNING' }, lastRun: null };

  beforeEach(() => {
    session = jasmine.createSpyObj('SessionStorageService', ['getItem']);
    session.getItem.and.callFake((key: string) =>
      key === 'serviceLineDetails'
        ? JSON.stringify({ vanID: 403 })
        : key === 'userName'
          ? 'nurse'
          : null
    );
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        SyncStatusService,
        { provide: SessionStorageService, useValue: session },
      ],
    });
    service = TestBed.inject(SyncStatusService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('starts a run with the scope, the van and the user', () => {
    service.start('UPLOAD').subscribe();
    const req = http.expectOne(environment.syncStartUrl);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      scope: 'UPLOAD',
      vanID: 403,
      user: 'nurse',
    });
    req.flush(envelope({ runId: 1 }));
  });

  it('reads the status without the loading spinner', fakeAsync(() => {
    const seen: any[] = [];
    const sub = service.watch().subscribe(s => seen.push(s));
    const req = http.expectOne(environment.syncStatusUrl);
    expect(req.request.headers.has('X-Skip-Loader')).toBeTrue();
    req.flush(envelope(idle));
    expect(seen[seen.length - 1]).toEqual(idle as any);
    sub.unsubscribe();
    tick(SyncStatusService.IDLE_INTERVAL_MS);
  }));

  it('reads every 2 seconds during a run and every 30 seconds otherwise', fakeAsync(() => {
    const sub = service.watch().subscribe();
    http.expectOne(environment.syncStatusUrl).flush(envelope(running));

    tick(SyncStatusService.RUNNING_INTERVAL_MS);
    http.expectOne(environment.syncStatusUrl).flush(envelope(idle));

    tick(SyncStatusService.RUNNING_INTERVAL_MS);
    http.expectNone(environment.syncStatusUrl);
    tick(
      SyncStatusService.IDLE_INTERVAL_MS - SyncStatusService.RUNNING_INTERVAL_MS
    );
    http.expectOne(environment.syncStatusUrl).flush(envelope(idle));
    sub.unsubscribe();
  }));

  it('tells when a run starts or ends, and not on the first read', fakeAsync(() => {
    let changes = 0;
    service.runChanges().subscribe(() => changes++);
    const sub = service.watch().subscribe();
    http.expectOne(environment.syncStatusUrl).flush(envelope(idle));
    expect(changes).toBe(0);

    tick(SyncStatusService.IDLE_INTERVAL_MS);
    http.expectOne(environment.syncStatusUrl).flush(envelope(running));
    expect(changes).toBe(1);

    tick(SyncStatusService.RUNNING_INTERVAL_MS);
    http.expectOne(environment.syncStatusUrl).flush(envelope(running));
    expect(changes).toBe(1);

    tick(SyncStatusService.RUNNING_INTERVAL_MS);
    http.expectOne(environment.syncStatusUrl).flush(envelope(idle));
    expect(changes).toBe(2);
    sub.unsubscribe();
  }));

  it('stops reading when nobody is watching', fakeAsync(() => {
    const sub = service.watch().subscribe();
    http.expectOne(environment.syncStatusUrl).flush(envelope(running));
    sub.unsubscribe();
    tick(SyncStatusService.IDLE_INTERVAL_MS);
    http.expectNone(environment.syncStatusUrl);
  }));

  it('keeps the last status when a read fails', fakeAsync(() => {
    const seen: any[] = [];
    const sub = service.watch().subscribe(s => seen.push(s));
    http.expectOne(environment.syncStatusUrl).flush(envelope(running));
    tick(SyncStatusService.RUNNING_INTERVAL_MS);
    http
      .expectOne(environment.syncStatusUrl)
      .error(new ProgressEvent('offline'));
    expect(seen[seen.length - 1]).toEqual(running as any);
    sub.unsubscribe();
  }));

  it('lists documents before records in what needs attention', () => {
    let rows: any[] = [];
    service.attention().subscribe(r => (rows = r ?? []));
    http.expectOne(environment.syncAttentionUrl).flush(
      envelope({
        records: [{ tableName: 't_visit', reason: 'dup', failedRows: 2 }],
        documents: [
          { tableName: 'tb_diagnostic_document', reason: 'x', failedRows: 1 },
        ],
      })
    );
    expect(rows.map(r => r.tableName)).toEqual([
      'tb_diagnostic_document',
      't_visit',
    ]);
  });

  it('reads the runs and one run', () => {
    let runs: any[] = [];
    service.runs(5).subscribe(r => (runs = r ?? []));
    http
      .expectOne(`${environment.syncRunsUrl}?limit=5`)
      .flush(envelope({ runs: [{ id: 3 }] }));
    expect(runs.length).toBe(1);

    let run: any = null;
    service.run(3).subscribe(r => (run = r));
    http
      .expectOne(`${environment.syncRunsUrl}/3`)
      .flush({ statusCode: 5000, errorMessage: 'not found' });
    expect(run).toBeNull();
  });

  it('answers null, not an empty list, when a list cannot be read', () => {
    let rows: any = 'unset';
    service.attention().subscribe(r => (rows = r));
    http
      .expectOne(environment.syncAttentionUrl)
      .error(new ProgressEvent('offline'));
    expect(rows).toBeNull();

    let runs: any = 'unset';
    service.runs().subscribe(r => (runs = r));
    http
      .expectOne(`${environment.syncRunsUrl}?limit=10`)
      .flush({ statusCode: 5000, errorMessage: 'boom' });
    expect(runs).toBeNull();
  });

  it('drops a status read that is still on its way when a newer one is asked for', fakeAsync(() => {
    const seen: any[] = [];
    const sub = service.watch().subscribe(s => seen.push(s));
    const older = http.expectOne(environment.syncStatusUrl);
    service.refresh();
    expect(older.cancelled).toBeTrue();
    http.expectOne(environment.syncStatusUrl).flush(envelope(running));
    expect(seen[seen.length - 1]).toEqual(running as any);
    sub.unsubscribe();
  }));

  it('parses data sent as a JSON string', () => {
    expect(
      service.parse<any>({ statusCode: 200, data: '{"runId":9}' })
    ).toEqual({ runId: 9 });
    expect(service.parse<any>({ statusCode: 5000 })).toBeNull();
  });
});
