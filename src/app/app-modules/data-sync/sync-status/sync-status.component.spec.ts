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
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { BehaviorSubject, of } from 'rxjs';
import { SessionStorageService } from 'Common-UI/v2/registrar/services/session-storage.service';
import { ConfirmationService } from '../../core/services/confirmation.service';
import { HttpServiceService } from '../../core/services/http-service.service';
import { SyncStatus } from '../shared/model/sync.models';
import { SyncStatusService } from '../shared/service/sync-status.service';
import { SyncStatusComponent } from './sync-status.component';

describe('SyncStatusComponent', () => {
  let fixture: ComponentFixture<SyncStatusComponent>;
  let component: SyncStatusComponent;
  let status$: BehaviorSubject<SyncStatus | null>;
  let sync: jasmine.SpyObj<SyncStatusService>;
  let confirmation: jasmine.SpyObj<ConfirmationService>;
  let session: jasmine.SpyObj<SessionStorageService>;
  let router: jasmine.SpyObj<Router>;

  const base = (): SyncStatus => ({
    connection: {
      enabled: true,
      state: 'CONNECTED',
      user: 'stoptb1',
      lastError: null,
    },
    pending: { records: 0, documents: 0, needsAttention: 0 },
    auto: {
      enabled: true,
      online: true,
      lastOnlineAt: 0,
      nextCheckAt: 0,
      waitingAfterFailure: false,
    },
    run: null,
    lastRun: null,
  });

  const run = (outcome: any, extra: any = {}) => ({
    id: 5,
    scope: 'UPLOAD' as const,
    trigger: 'ONLINE' as const,
    startedBy: 'stoptb1',
    startedAt: 1,
    finishedAt: outcome === 'RUNNING' ? 0 : 2,
    outcome,
    currentStep: 'RECORDS',
    message: null,
    total: 10,
    done: 4,
    rejected: 1,
    sections: [
      {
        step: 'DOCUMENTS',
        name: 'Documents',
        status: 'DONE' as const,
        total: 2,
        done: 2,
        accepted: 2,
        rejected: 0,
        firstReason: null,
        tables: [],
      },
      {
        step: 'RECORDS',
        name: 'Visit',
        status: 'RUNNING' as const,
        total: 8,
        done: 2,
        accepted: 1,
        rejected: 1,
        firstReason: 'duplicate',
        tables: [
          {
            schema: 'db_iemr',
            table: 't_benvisitdetail',
            status: 'RUNNING' as const,
            total: 8,
            done: 2,
            accepted: 1,
            rejected: 1,
            firstReason: 'duplicate',
          },
          {
            schema: 'db_iemr',
            table: 't_empty',
            status: 'SKIPPED' as const,
            total: 0,
            done: 0,
            accepted: 0,
            rejected: 0,
            firstReason: null,
          },
        ],
      },
    ],
    ...extra,
  });

  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const el = (id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector('#' + id);

  const show = (status: SyncStatus) => {
    status$.next(status);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    status$ = new BehaviorSubject<SyncStatus | null>(null);
    sync = jasmine.createSpyObj('SyncStatusService', [
      'watch',
      'start',
      'cancel',
      'refresh',
      'attention',
      'runs',
      'run',
      'parse',
    ]);
    sync.watch.and.returnValue(status$.asObservable());
    sync.attention.and.returnValue(of([]));
    sync.runs.and.returnValue(of([]));
    sync.start.and.returnValue(of({ statusCode: 200, data: { runId: 6 } }));
    sync.cancel.and.returnValue(
      of({ statusCode: 200, data: { cancelled: true } })
    );
    sync.parse.and.callFake((res: any) =>
      res?.statusCode === 200 ? res.data : null
    );
    confirmation = jasmine.createSpyObj('ConfirmationService', ['alert']);
    session = jasmine.createSpyObj('SessionStorageService', ['getItem']);
    session.getItem.and.returnValue(null);
    router = jasmine.createSpyObj('Router', ['navigate']);
    spyOn(SyncStatusComponent.prototype, 'assignSelectedLanguage').and.stub();

    await TestBed.configureTestingModule({
      imports: [SyncStatusComponent],
      providers: [
        { provide: SyncStatusService, useValue: sync },
        { provide: ConfirmationService, useValue: confirmation },
        { provide: SessionStorageService, useValue: session },
        { provide: Router, useValue: router },
        { provide: HttpServiceService, useValue: {} },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(SyncStatusComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('says this is the central server and shows nothing else there', () => {
    const s = base();
    s.van = false;
    s.pending.records = 2962435;
    show(s);
    expect(el('syncNotAVan')).not.toBeNull();
    expect(el('syncHeadline')).toBeNull();
    expect(el('syncNow')).toBeNull();
    expect(sync.attention).not.toHaveBeenCalled();
  });

  it('shows the page on a van and where the server does not say', () => {
    const s = base();
    s.van = true;
    show(s);
    expect(el('syncNotAVan')).toBeNull();
    expect(el('syncHeadline')).not.toBeNull();
  });

  it('says everything is on central when nothing is waiting', () => {
    show(base());
    expect(component.headline).toBe('CLEAR');
    expect(text()).toContain('Everything on this laptop is on the central');
    expect(el('syncNow')).not.toBeNull();
    expect(el('syncStop')).toBeNull();
  });

  it('shows what is waiting and offers Sync now when no run is active', () => {
    const s = base();
    s.pending = { records: 412, documents: 1, needsAttention: 0 };
    show(s);
    expect(component.headline).toBe('WAITING');
    expect(text()).toContain('412 records and 1 document');
    expect(text()).toContain('upload automatically');
    expect(el('syncNow')).not.toBeNull();
  });

  it('tells the user to press Sync now where automatic sync is off', () => {
    const s = base();
    s.pending.records = 3;
    s.auto!.enabled = false;
    show(s);
    expect(text()).toContain('Press Sync now to send them');
  });

  it('shows a running run live, with Stop and without Sync now', () => {
    const s = base();
    s.run = run('RUNNING');
    show(s);
    expect(component.headline).toBe('RUNNING');
    // 4 handled, 1 of them not accepted
    expect(text()).toContain('Syncing: 3 of 10 sent');
    expect(text()).toContain(
      'Started automatically when the laptop came online'
    );
    expect(el('syncNow')).toBeNull();
    expect(el('syncStop')).not.toBeNull();
    expect(text()).toContain('Documents');
    expect(text()).toContain('Visit');
    expect(el('syncRun')).not.toBeNull();
    expect(text()).toContain('1 did not go through');
  });

  it('opens a section to its tables and leaves out tables with nothing to send', () => {
    const s = base();
    s.run = run('RUNNING');
    show(s);
    expect(text()).not.toContain('t_benvisitdetail');

    component.toggle(s.run!, s.run!.sections![1]);
    fixture.detectChanges();

    expect(text()).toContain('t_benvisitdetail');
    expect(text()).toContain('duplicate');
    const cells = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('tr')
    )
      .find(r => (r.textContent ?? '').includes('t_benvisitdetail'))!
      .querySelectorAll('td');
    // sent, waiting, not accepted
    expect(cells[3].textContent?.trim()).toBe('1');
    expect(cells[4].textContent?.trim()).toBe('6');
    expect(cells[5].textContent?.trim()).toBe('1');
    expect(text()).not.toContain('t_empty');
  });

  it('says a run stopped for lack of internet and that the rest goes next time', () => {
    const s = base();
    s.pending.records = 269;
    s.lastRun = run('INTERRUPTED', {
      message: 'No connection to the central server',
    });
    show(s);
    expect(el('syncStopped')).not.toBeNull();
    expect(text()).toContain('Stopped: No connection to the central server');
    expect(text()).toContain('still waiting');
  });

  it('asks for a central login when the laptop is not connected', () => {
    const s = base();
    s.connection.state = 'RECONNECT_NEEDED';
    show(s);
    expect(component.headline).toBe('LOGIN');
    expect(el('syncNow')).toBeNull();
    (el('syncLogin') as HTMLButtonElement).click();
    expect(router.navigate).toHaveBeenCalledWith(['datasync/sync-login']);
  });

  it('does not ask for a login after a Data Sync login in this session', () => {
    session.getItem.and.callFake((key: string) =>
      key === 'serverKey' ? 'KEY' : null
    );
    const s = base();
    s.connection.state = 'DISABLED';
    show(s);
    expect(component.headline).toBe('CLEAR');
  });

  it('starts an upload with Sync now and reports why it could not start', () => {
    show(base());
    (el('syncNow') as HTMLButtonElement).click();
    expect(sync.start).toHaveBeenCalledWith('UPLOAD');
    expect(sync.refresh).toHaveBeenCalled();

    sync.start.and.returnValue(
      of({ statusCode: 5000, errorMessage: 'Not connected' })
    );
    component.syncNow();
    expect(confirmation.alert).toHaveBeenCalledWith('Not connected', 'error');
  });

  it('lists what did not go through', () => {
    sync.attention.and.returnValue(
      of([
        {
          tableName: 't_prescription',
          reason: 'duplicate row',
          failedRows: 3,
          lastTried: '05-12-2026 19:00',
        },
      ])
    );
    const s = base();
    s.pending.needsAttention = 3;
    show(s);
    fixture.detectChanges();
    expect(component.headline).toBe('ATTENTION');
    expect(el('syncAttention')).not.toBeNull();
    expect(text()).toContain('t_prescription');
    expect(text()).toContain('duplicate row');
    expect(el('syncAttentionCount')?.textContent).toContain('3');
    expect(el('syncAttention')?.textContent).toContain(
      'tried again on the next sync'
    );
  });

  it('puts what needs attention above the last sync', () => {
    sync.attention.and.returnValue(
      of([
        {
          tableName: 'tb_diagnostic_document',
          reason: 'File not readable on this laptop: decrypt failed',
          failedRows: 2,
          lastTried: null,
        },
      ])
    );
    const s = base();
    s.lastRun = run('PARTIAL') as any;
    show(s);
    fixture.detectChanges();
    const attention = el('syncAttention')!;
    const lastSync = el('syncRun')!;
    expect(
      attention.compareDocumentPosition(lastSync) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(attention.textContent).toContain('missing or damaged');
  });

  it('leaves out sections that had nothing to send', () => {
    const s = base();
    const last = run('SUCCESS') as any;
    last.sections.push({
      step: 'RECORDS',
      name: 'Cancer Transaction',
      status: 'SKIPPED',
      total: 0,
      done: 0,
      accepted: 0,
      rejected: 0,
      firstReason: null,
      tables: [],
    });
    s.lastRun = last;
    show(s);
    expect(text()).toContain('Visit');
    expect(text()).not.toContain('Cancer Transaction');
    expect(text()).not.toContain('Nothing to send');
    expect(el('syncNothingSent')).toBeNull();
  });

  it('says so when nothing needed sending in the last sync', () => {
    const s = base();
    const last = run('SUCCESS', { total: 0, done: 0, rejected: 0 }) as any;
    last.sections.forEach((section: any) => (section.status = 'SKIPPED'));
    s.lastRun = last;
    show(s);
    expect(el('syncNothingSent')).not.toBeNull();
    expect(el('syncGroupName')).toBeNull();
  });

  it('shows when a section last sent something, and a dash when not known', () => {
    const s = base();
    const last = run('SUCCESS') as any;
    last.sections[0].lastSentAt = new Date(2026, 11, 17, 18, 16).getTime();
    s.lastRun = last;
    show(s);
    const rows = el('syncRun')!.querySelectorAll('tbody tr');
    expect(rows[0].textContent).toContain('17-12-2026 18:16');
    expect(rows[1].querySelectorAll('td')[6].textContent?.trim()).toBe('-');
  });

  it('loads what needs attention again when a run ends', () => {
    const s = base();
    s.run = run('RUNNING');
    show(s);
    sync.attention.calls.reset();

    const done = base();
    done.lastRun = run('PARTIAL');
    show(done);

    expect(sync.attention).toHaveBeenCalledTimes(1);
  });

  it('loads what needs attention when the page opens during a run', () => {
    const s = base();
    s.run = run('RUNNING');
    show(s);
    expect(sync.attention).toHaveBeenCalledTimes(1);
  });

  it('keeps the list and reads it again after a read that failed', () => {
    const row = {
      tableName: 't_prescription',
      reason: 'duplicate row',
      failedRows: 3,
      lastTried: null,
    };
    sync.attention.and.returnValue(of([row]));
    show(base());
    expect(component.attention.length).toBe(1);

    sync.attention.and.returnValue(of(null));
    component.loadAttention();
    expect(component.attention.length).toBe(1);

    sync.attention.calls.reset();
    sync.attention.and.returnValue(of([row]));
    show(base());
    expect(sync.attention).toHaveBeenCalledTimes(1);
  });

  it('shows a download from central as running, without Stop or Sync now', () => {
    const s = base();
    s.run = run('RUNNING', { scope: 'MASTERS', sections: [] });
    show(s);
    expect(text()).toContain('Masters download is running');
    expect(el('syncStop')).toBeNull();
    expect(el('syncNow')).toBeNull();
  });

  it('says so when the sync could not be stopped', () => {
    const s = base();
    s.run = run('RUNNING');
    show(s);
    sync.cancel.and.returnValue(
      of({ statusCode: 200, data: { cancelled: false } })
    );
    (el('syncStop') as HTMLButtonElement).click();
    expect(confirmation.alert).toHaveBeenCalledWith(
      'The sync could not be stopped',
      'error'
    );
  });

  it('opens a section from the keyboard', () => {
    const s = base();
    s.run = run('RUNNING');
    show(s);
    const row = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('#syncRun tr')
    ).find(r => (r.textContent ?? '').includes('Visit')) as HTMLElement;
    expect(row.getAttribute('tabindex')).toBe('0');
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    fixture.detectChanges();
    expect(text()).toContain('t_benvisitdetail');
  });

  it('lists the earlier syncs', () => {
    sync.runs.and.returnValue(of([run('PARTIAL') as any]));
    show(base());
    fixture.detectChanges();
    expect(sync.runs).toHaveBeenCalledWith(10);
    expect(el('syncHistory')).not.toBeNull();
    expect(text()).toContain('Finished, but some did not go through');
  });

  it('does not open a section that has no tables to show', () => {
    const s = base();
    s.run = run('RUNNING');
    show(s);
    component.toggle(s.run!, s.run!.sections![0]);
    expect(component.isOpen(s.run!, s.run!.sections![0])).toBeFalse();
  });
});
