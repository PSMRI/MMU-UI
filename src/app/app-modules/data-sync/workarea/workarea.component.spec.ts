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
import { BehaviorSubject, Subject, of } from 'rxjs';
import { SessionStorageService } from 'Common-UI/v2/registrar/services/session-storage.service';
import { CentralAuthService } from '../../core/services/central-auth.service';
import { ConfirmationService } from '../../core/services/confirmation.service';
import { HttpServiceService } from '../../core/services/http-service.service';
import { DataSyncService } from '../shared/service/data-sync.service';
import { SyncStatusService } from '../shared/service/sync-status.service';
import { WorkareaComponent } from './workarea.component';

describe('WorkareaComponent', () => {
  let component: WorkareaComponent;
  let fixture: ComponentFixture<WorkareaComponent>;
  let status$: BehaviorSubject<any>;
  let sync: jasmine.SpyObj<SyncStatusService>;
  let dataSync: jasmine.SpyObj<DataSyncService>;
  let confirmation: jasmine.SpyObj<ConfirmationService>;
  let session: jasmine.SpyObj<SessionStorageService>;
  let router: jasmine.SpyObj<Router>;

  const started = (runId: number, alreadyRunning = false) =>
    of({ statusCode: 200, data: { runId, alreadyRunning } });

  const finished = (id: number, outcome: string, extra: any = {}) => ({
    run: null,
    lastRun: { id, outcome, total: 4, sections: [], message: null, ...extra },
  });

  beforeEach(async () => {
    status$ = new BehaviorSubject<any>(null);
    sync = jasmine.createSpyObj('SyncStatusService', [
      'watch',
      'start',
      'refresh',
      'parse',
      'run',
    ]);
    sync.watch.and.returnValue(status$.asObservable());
    sync.parse.and.callFake((res: any) =>
      res?.statusCode === 200 ? res.data : null
    );
    dataSync = jasmine.createSpyObj('DataSyncService', [
      'downSyncProgress',
      'syncDownloadDataProgress',
    ]);
    // no down-sync has run since the server started
    dataSync.downSyncProgress.and.returnValue(
      of({ statusCode: 200, data: { inProgress: false, totalTables: 0 } })
    );
    confirmation = jasmine.createSpyObj('ConfirmationService', [
      'alert',
      'confirm',
    ]);
    confirmation.confirm.and.returnValue(of(true) as any);
    session = jasmine.createSpyObj('SessionStorageService', ['getItem']);
    session.getItem.and.callFake((key: string) =>
      key === 'serviceLineDetails' ? JSON.stringify({ vanID: 403 }) : null
    );
    router = jasmine.createSpyObj('Router', ['navigate']);
    const centralAuth = jasmine.createSpyObj('CentralAuthService', [
      'getStatus',
      'parseStatus',
    ]);
    centralAuth.getStatus.and.returnValue(of({}));
    centralAuth.parseStatus.and.returnValue(null);
    spyOn(WorkareaComponent.prototype, 'assignSelectedLanguage').and.stub();

    await TestBed.configureTestingModule({
      imports: [WorkareaComponent],
      providers: [
        { provide: SyncStatusService, useValue: sync },
        { provide: DataSyncService, useValue: dataSync },
        { provide: ConfirmationService, useValue: confirmation },
        { provide: SessionStorageService, useValue: session },
        { provide: Router, useValue: router },
        { provide: CentralAuthService, useValue: centralAuth },
        { provide: HttpServiceService, useValue: {} },
      ],
    })
      // the page's own behaviour is tested here; its template is covered by the build
      .overrideComponent(WorkareaComponent, { set: { template: '' } })
      .compileComponents();
    fixture = TestBed.createComponent(WorkareaComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('opens without sending the user to the Data Sync login', () => {
    expect(component).toBeTruthy();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('gets the Ni-kshay failed list as a background run and reports the count', () => {
    sync.start.and.returnValue(started(11));
    component.syncFailedNikshayBeneficiaries();
    expect(sync.start).toHaveBeenCalledWith('NIKSHAY_FAILED');
    expect(component.busy).toBeTrue();

    status$.next(finished(11, 'SUCCESS'));

    expect(component.busy).toBeFalse();
    expect(confirmation.alert).toHaveBeenCalledWith(
      'Ni-kshay failed list updated: 4 record(s)',
      'success'
    );
  });

  it('waits while its own run is the active one', () => {
    sync.start.and.returnValue(started(11));
    component.syncFailedNikshayBeneficiaries();

    status$.next({ run: { id: 11, scope: 'NIKSHAY_FAILED' }, lastRun: null });

    expect(component.busy).toBeTrue();
    expect(confirmation.alert).not.toHaveBeenCalled();
  });

  it('finds its finished run by id when a later run has ended since', () => {
    sync.start.and.returnValue(started(11));
    sync.run.and.returnValue(
      of({ id: 11, outcome: 'SUCCESS', total: 2, sections: [] } as any)
    );
    component.syncFailedNikshayBeneficiaries();

    status$.next(finished(12, 'SUCCESS'));

    expect(sync.run).toHaveBeenCalledWith(11);
    expect(component.busy).toBeFalse();
    expect(confirmation.alert).toHaveBeenCalledWith(
      'Ni-kshay failed list updated: 2 record(s)',
      'success'
    );
  });

  it('keeps its buttons off while any run is active, whoever started it', () => {
    expect(component.busy).toBeFalse();
    status$.next({ run: { id: 30, scope: 'UPLOAD' }, lastRun: null });
    expect(component.busy).toBeTrue();
    status$.next({ run: null, lastRun: null });
    expect(component.busy).toBeFalse();
  });

  it('does nothing more when the user has left before the run was accepted', () => {
    const pending = new Subject<any>();
    sync.start.and.returnValue(pending.asObservable());
    component.syncDownloadData();
    component.ngOnDestroy();

    pending.next({
      statusCode: 200,
      data: { runId: 15, alreadyRunning: false },
    });

    expect(component.showProgressBar).toBeFalse();
  });

  it('shows the result of the last down-sync again when the user comes back', () => {
    dataSync.downSyncProgress.and.returnValue(
      of({
        statusCode: 200,
        data: {
          inProgress: false,
          totalTables: 4,
          failedTables: 't_a | ',
          tableResults: [{ groupName: 'Visit', status: 'FAILED' }],
        },
      })
    );
    confirmation.alert.calls.reset();

    component.ngOnInit();

    expect(component.downSyncFinished).toBeTrue();
    expect(component.downSyncFailedTables).toEqual(['t_a']);
    // shown again, not announced again
    expect(confirmation.alert).not.toHaveBeenCalled();
  });

  it('says so when another sync is already running', () => {
    sync.start.and.returnValue(started(9, true));
    component.inventorySyncDataDownload();
    expect(component.busy).toBeFalse();
    expect(confirmation.alert).toHaveBeenCalledWith(
      'Another sync is running. Please wait for it to finish.',
      'info'
    );
  });

  it('reports why a run could not start', () => {
    sync.start.and.returnValue(
      of({ statusCode: 5000, errorMessage: 'Not connected' })
    );
    component.inventorySyncDataDownload();
    expect(confirmation.alert).toHaveBeenCalledWith('Not connected', 'error');
    expect(component.busy).toBeFalse();
  });

  it('reports an inventory download that did not finish with its reason', () => {
    sync.start.and.returnValue(started(12));
    component.inventorySyncDataDownload();
    status$.next(
      finished(12, 'PARTIAL', {
        sections: [{ firstReason: 'Nothing was downloaded' }],
      })
    );
    expect(confirmation.alert).toHaveBeenCalledWith(
      'Inventory download did not finish. Nothing was downloaded',
      'error'
    );
  });

  it('reads the table-by-table result when the down-sync run has ended', () => {
    sync.start.and.returnValue(started(13));
    dataSync.downSyncProgress.and.returnValue(
      of({
        statusCode: 200,
        data: { failedTables: '', tableResults: [], failedRecordCount: 0 },
      })
    );
    component.startDownSync();
    expect(sync.start).toHaveBeenCalledWith('DOWNSYNC');
    expect(component.downSyncInProgress).toBeTrue();

    status$.next(finished(13, 'SUCCESS'));

    expect(component.downSyncInProgress).toBeFalse();
    expect(component.downSyncFinished).toBeTrue();
    expect(confirmation.alert).toHaveBeenCalledWith(
      'Down-sync finished successfully'
    );
  });

  it('reports a down-sync that was cut off without reading a result', () => {
    sync.start.and.returnValue(started(14));
    component.startDownSync();
    status$.next(
      finished(14, 'INTERRUPTED', {
        message: 'No connection to the central server',
      })
    );
    expect(component.downSyncFinished).toBeFalse();
    expect(confirmation.alert).toHaveBeenCalledWith(
      'Down-sync stopped. No connection to the central server',
      'error'
    );
  });

  it('starts the masters download as a background run', () => {
    sync.start.and.returnValue(started(15));
    component.syncDownloadData();
    expect(sync.start).toHaveBeenCalledWith('MASTERS');
    expect(component.showProgressBar).toBeTrue();
    component.ngOnDestroy();
  });

  it('needs a Data Sync login to generate Beneficiary IDs by hand', () => {
    expect(component.hasServerKey).toBeFalse();
  });
});
