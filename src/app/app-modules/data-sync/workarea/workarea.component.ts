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

import {
  Component,
  OnInit,
  ChangeDetectorRef,
  OnDestroy,
  DoCheck,
} from '@angular/core';
import { Router } from '@angular/router';
import { ConfirmationService } from '../../core/services/confirmation.service';
import { DataSyncService } from './../shared/service/data-sync.service';
import { DataSyncUtils } from '../shared/utility/data-sync-utility';
import { FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { HttpServiceService } from '../../core/services/http-service.service';
import { SetLanguageComponent } from '../../core/components/set-language.component';
import { SessionStorageService } from 'Common-UI/v2/registrar/services/session-storage.service';
import { NgIf, NgFor, DatePipe } from '@angular/common';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideHourglass,
  lucideSquareMinus,
  lucideCircleCheckBig,
  lucideCircleAlert,
  lucideCheck,
  lucideDownload,
  lucideRefreshCw,
  lucideUpload,
  lucideArrowLeftRight,
  lucideChevronDown,
  lucideChevronRight,
} from '@ng-icons/lucide';
import { ZardTabComponent, ZardTabGroupComponent } from 'Common-UI/v2/ui/tabs';
import { cardImports } from 'Common-UI/v2/ui/card';
import { ZardButtonComponent } from 'Common-UI/v2/ui/button';
import { ZardSelectImports } from 'Common-UI/v2/ui/select';
import {
  ZardTableComponent,
  ZardTableHeaderComponent,
  ZardTableBodyComponent,
  ZardTableRowComponent,
  ZardTableHeadComponent,
  ZardTableCellComponent,
} from 'Common-UI/v2/ui/table';
import { environment } from 'src/environments/environment';
import { CentralAuthService } from '../../core/services/central-auth.service';
import { Subscription } from 'rxjs';
import { skip } from 'rxjs/operators';
import { SyncStatusComponent } from '../sync-status/sync-status.component';
import { SyncStatusService } from '../shared/service/sync-status.service';
import { SyncRun, SyncScope } from '../shared/model/sync.models';

@Component({
  standalone: true,
  selector: 'app-workarea',
  templateUrl: './workarea.component.html',
  imports: [
    NgIf,
    NgFor,
    DatePipe,
    ReactiveFormsModule,
    NgIcon,
    ZardTabComponent,
    ZardTabGroupComponent,
    ZardButtonComponent,
    ...cardImports,
    ...ZardSelectImports,
    ZardTableComponent,
    ZardTableHeaderComponent,
    ZardTableBodyComponent,
    ZardTableRowComponent,
    ZardTableHeadComponent,
    ZardTableCellComponent,
    SyncStatusComponent,
  ],
  viewProviders: [
    provideIcons({
      lucideHourglass,
      lucideSquareMinus,
      lucideCircleCheckBig,
      lucideCircleAlert,
      lucideCheck,
      lucideDownload,
      lucideRefreshCw,
      lucideUpload,
      lucideArrowLeftRight,
      lucideChevronDown,
      lucideChevronRight,
    }),
  ],
})
/**
 * The Data Sync page: the upload status on top (SyncStatusComponent), and under
 * "Get from central" what this laptop downloads on request. Every action starts
 * a background run on the laptop's server and this page waits for it.
 */
export class WorkareaComponent implements OnInit, DoCheck, OnDestroy {
  generateBenIDForm!: FormGroup;
  current_language_set: any;
  /** an action started from this page is waiting for its run */
  waitingForRun = false;
  private runSubscription: Subscription | null = null;
  private statusSubscription: Subscription | null = null;
  private destroyed = false;
  /** the run that is active on the server right now, if any */
  activeRun: SyncRun | null = null;

  constructor(
    private router: Router,
    private changeDetectorRef: ChangeDetectorRef,
    private confirmationService: ConfirmationService,
    private dataSyncService: DataSyncService,
    private fb: FormBuilder,
    private httpServiceService: HttpServiceService,
    readonly sessionstorage: SessionStorageService,
    private centralAuthService: CentralAuthService,
    private syncStatusService: SyncStatusService
  ) {}

  benID_Count: any;

  ngOnInit() {
    this.assignSelectedLanguage();
    this.loadAutoTopUpStatus();
    this.generateBenIDForm = new DataSyncUtils(this.fb).createBenIDForm();
    // any run that is active, however it was started, keeps the buttons of this page off
    this.statusSubscription = this.syncStatusService
      .watch()
      .subscribe(status => (this.activeRun = status?.run ?? null));
    this.restoreDownSync();
  }
  ngDoCheck() {
    this.assignSelectedLanguage();
  }

  assignSelectedLanguage() {
    const getLanguageJson = new SetLanguageComponent(this.httpServiceService);
    getLanguageJson.setLanguage();
    this.current_language_set = getLanguageJson.currentLanguageObject;
  }
  ngOnDestroy() {
    // a run that was started carries on at the server; only the watching stops
    this.destroyed = true;
    this.runSubscription?.unsubscribe();
    this.statusSubscription?.unsubscribe();
    clearInterval(this.intervalref);
  }

  /** Nothing can start while a run is active, whoever started it. */
  get busy(): boolean {
    return (
      this.showProgressBar ||
      this.downSyncInProgress ||
      this.waitingForRun ||
      !!this.activeRun
    );
  }

  /** Generating BenIDs by hand uses the central session of a Data Sync login. */
  get hasServerKey(): boolean {
    return !!this.sessionstorage.getItem('serverKey');
  }

  /**
   * Starts a background run of the scope and calls back when that run has
   * finished. Reports why when the run cannot start.
   */
  private startRun(
    scope: SyncScope,
    onStarted: () => void,
    onFinished: (run: SyncRun) => void
  ) {
    this.waitingForRun = true;
    this.syncStatusService.start(scope).subscribe({
      next: (res: any) => {
        const started = this.syncStatusService.parse<any>(res);
        if (!started) {
          this.waitingForRun = false;
          this.confirmationService.alert(
            res?.errorMessage || 'Could not be started',
            'error'
          );
          return;
        }
        if (started.alreadyRunning) {
          this.waitingForRun = false;
          this.confirmationService.alert(
            'Another sync is running. Please wait for it to finish.',
            'info'
          );
          return;
        }
        if (this.destroyed) {
          // the user left while the request was on its way; the run carries on at the server
          return;
        }
        onStarted();
        this.whenRunEnds(started.runId, onFinished);
        this.syncStatusService.refresh();
      },
      error: () => {
        this.waitingForRun = false;
        this.confirmationService.alert(
          'The server on this laptop did not answer',
          'error'
        );
      },
    });
  }

  /**
   * Calls back once the run is no longer the active one. The finished run is
   * read by its id, so it is found even when another run has started and
   * ended since.
   */
  private whenRunEnds(runId: number, onFinished: (run: SyncRun) => void) {
    this.runSubscription?.unsubscribe();
    this.runSubscription = this.syncStatusService.watch().subscribe(status => {
      if (!status || status.run?.id === runId) {
        return;
      }
      this.runSubscription?.unsubscribe();
      this.runSubscription = null;
      const finish = (run: SyncRun | null) => {
        if (this.destroyed) {
          return;
        }
        this.waitingForRun = false;
        if (run) {
          onFinished(run);
        }
      };
      if (status.lastRun?.id === runId) {
        finish(status.lastRun);
      } else {
        this.syncStatusService.run(runId).subscribe(run => finish(run));
      }
    });
  }

  /** The words for a run that did not go through. */
  private runProblem(run: SyncRun): string {
    return (
      run.message ||
      run.sections?.find(s => !!s.firstReason)?.firstReason ||
      'It did not finish'
    );
  }

  showProgressBar = false;
  progressValue = 0;
  failedMasterList: any;
  intervalref: any;

  syncDownloadData() {
    this.failedMasterList = undefined;
    this.progressValue = 0;
    this.confirmationService
      .confirm('info', 'Confirm to download data')
      .subscribe(result => {
        if (result) {
          this.startRun(
            'MASTERS',
            () => {
              this.showProgressBar = true;
              this.intervalref = setInterval(() => {
                this.syncDownloadProgressStatus();
              }, 2000);
            },
            run => {
              // the progress poll shows the result; this covers a run that ended before it could
              if (this.showProgressBar && run.outcome !== 'SUCCESS') {
                this.showProgressBar = false;
                clearInterval(this.intervalref);
                this.confirmationService.alert(this.runProblem(run), 'error');
              }
            }
          );
        }
      });
  }

  /** Gets the list of beneficiaries whose Ni-kshay registration failed at central. */
  syncFailedNikshayBeneficiaries() {
    this.startRun(
      'NIKSHAY_FAILED',
      () => undefined,
      run => {
        if (run.outcome === 'SUCCESS') {
          this.confirmationService.alert(
            'Ni-kshay failed list updated: ' + run.total + ' record(s)',
            'success'
          );
        } else {
          this.confirmationService.alert(
            'Ni-kshay failed list could not be fetched. ' +
              this.runProblem(run),
            'error'
          );
        }
      }
    );
  }

  syncDownloadProgressStatus() {
    this.dataSyncService.syncDownloadDataProgress().subscribe((res: any) => {
      if (res.statusCode === 200 && res.data) {
        this.progressValue = res.data.percentage;

        if (this.progressValue >= 100) {
          this.failedMasterList = res.data.failedMasters.split('|');
          if (
            this.failedMasterList !== undefined &&
            this.failedMasterList !== null &&
            this.failedMasterList.length > 0 &&
            this.failedMasterList[this.failedMasterList.length - 1].trim() ===
              ''
          )
            this.failedMasterList.pop();
          this.showProgressBar = false;
          clearInterval(this.intervalref);
          this.confirmationService.alert('Master download finished');
        }
      }
    });
  }

  /* ------------------------------------------------------------------
   * Down-sync : central -> local
   *
   * Its own progress state, deliberately not shared with showProgressBar /
   * progressValue - those belong to the up-sync and the master download, and a
   * shared flag would let one sync's progress bar be cleared by the other.
   * ------------------------------------------------------------------ */
  downSyncInProgress = false;
  downSyncStatus: any = null;
  downSyncFailedTables: string[] = [];
  downSyncGroups: any[] = [];
  downSyncFinished = false;

  startDownSync() {
    const serviceLineDetails =
      this.sessionstorage.getItem('serviceLineDetails');
    const vanID = serviceLineDetails
      ? JSON.parse(serviceLineDetails).vanID
      : undefined;

    if (!vanID) {
      this.confirmationService.alert(
        'Van details are not available, cannot start the down-sync',
        'error'
      );
      return;
    }

    this.confirmationService
      .confirm('info', 'Confirm to download data from central')
      .subscribe(result => {
        if (!result) return;

        this.downSyncStatus = null;
        this.downSyncFailedTables = [];
        this.downSyncGroups = [];
        this.downSyncFinished = false;

        this.startRun(
          'DOWNSYNC',
          () => (this.downSyncInProgress = true),
          run => {
            if (run.outcome === 'INTERRUPTED' || run.outcome === 'CANCELLED') {
              this.downSyncInProgress = false;
              this.confirmationService.alert(
                'Down-sync stopped. ' + this.runProblem(run),
                'error'
              );
              return;
            }
            // the run is over; its table-by-table result is read from the down-sync itself
            this.loadDownSyncResult(true);
          }
        );
      });
  }

  /**
   * Shows the table-by-table result the server keeps of its last down-sync.
   *
   * @param announce tell the user how it went; false when the result is only
   *                 being shown again after the user came back to the page
   */
  private loadDownSyncResult(announce: boolean) {
    this.dataSyncService.downSyncProgress().subscribe(
      (res: any) => {
        if (this.destroyed) {
          return;
        }
        const status =
          res && res.statusCode === 200 && res.data
            ? typeof res.data === 'string'
              ? JSON.parse(res.data)
              : res.data
            : null;
        if (status?.inProgress) {
          // still going (the user came back while it runs): show it when it ends
          this.downSyncInProgress = true;
          this.whenNoDownSyncRuns(() => this.loadDownSyncResult(true));
          return;
        }
        this.downSyncInProgress = false;
        if (!status) {
          if (announce) {
            this.confirmationService.alert(
              res && res.errorMessage
                ? res.errorMessage
                : 'Could not run the down-sync',
              'error'
            );
          }
          return;
        }
        if (!announce && !(status.totalTables > 0)) {
          // no down-sync has run since the server started: nothing to show
          return;
        }

        this.downSyncStatus = status;
        this.downSyncFailedTables = this.parseFailedTables(status.failedTables);
        this.downSyncGroups = this.buildGroups(status.tableResults);
        this.downSyncFinished = true;
        if (!announce) {
          return;
        }

        const failedTables = this.downSyncFailedTables.length;
        const failedRecords = status.failedRecordCount || 0;
        const conflicts = status.conflicts || 0;
        const outstanding = status.outstandingConflicts || 0;

        if (failedTables > 0 || failedRecords > 0) {
          const parts = [];
          if (failedTables > 0) parts.push(failedTables + ' table(s)');
          if (failedRecords > 0) parts.push(failedRecords + ' record(s)');
          this.confirmationService.alert(
            'Down-sync finished, but ' + parts.join(' and ') + ' failed',
            'error'
          );
        } else if (conflicts > 0 || outstanding > 0) {
          const pending = outstanding || conflicts;
          this.confirmationService.alert(
            'Down-sync finished. ' +
              pending +
              (pending === 1
                ? ' record was changed here and at central, so it was left as it is and needs review.'
                : ' records were changed here and at central, so they were left as they are and need review.'),
            'warn'
          );
        } else {
          this.confirmationService.alert('Down-sync finished successfully');
        }
      },
      () => {
        this.downSyncInProgress = false;
        if (announce) {
          this.confirmationService.alert(
            'Could not read the result of the down-sync',
            'error'
          );
        }
      }
    );
  }

  /**
   * When the user comes back to this page: a down-sync that is still running
   * is shown as running, and the result of the last one is shown again.
   */
  private restoreDownSync() {
    this.loadDownSyncResult(false);
  }

  private whenNoDownSyncRuns(then: () => void) {
    this.runSubscription?.unsubscribe();
    // the first value is the status as last read, which may be older than the down-sync; wait for a fresh one
    this.runSubscription = this.syncStatusService
      .watch()
      .pipe(skip(1))
      .subscribe(status => {
        if (status && status.run?.scope !== 'DOWNSYNC') {
          this.runSubscription?.unsubscribe();
          this.runSubscription = null;
          then();
        }
      });
  }

  private buildGroups(tableResults: any[]): any[] {
    if (!tableResults || tableResults.length === 0) return [];

    const byGroup = new Map<string, any>();
    for (const t of tableResults) {
      const name = t.groupName || 'Other';
      if (!byGroup.has(name)) {
        byGroup.set(name, {
          groupName: name,
          total: 0,
          succeeded: 0,
          failedTables: 0,
          failedRecords: 0,
          conflicts: 0,
        });
      }
      const g = byGroup.get(name);
      g.total++;
      if (t.status === 'FAILED') g.failedTables++;
      // PARTIAL means the table was delivered but some of its records were not,
      // so it must not be counted as a clean success
      if (t.status === 'SUCCESS') g.succeeded++;
      // CONFLICT means delivered, so the table still counts towards the tally
      if (t.status === 'CONFLICT') g.succeeded++;
      g.failedRecords += t.failedRecords || 0;
      g.conflicts += t.conflicts || 0;
    }

    const groups: any[] = [];
    byGroup.forEach((g: any) => {
      let status = 'success';
      if (g.failedTables === g.total) {
        status = 'failed';
      } else if (g.failedTables > 0 || g.failedRecords > 0) {
        status = 'partial';
      } else if (g.conflicts > 0) {
        status = 'conflict';
      }
      groups.push({ ...g, status });
    });
    return groups;
  }

  /** the API sends the failed tables as the toString() of a list, e.g. "[a, b]" */
  private parseFailedTables(failedTables: any): string[] {
    if (!failedTables) return [];
    return (
      String(failedTables)
        .replace(/^\[|\]$/g, '')
        // the API joins the names with ' | ' (see DownSyncDataFromServerImpl)
        .split(/\s*[|,]\s*/)
        .map((t: string) => t.trim())
        .filter((t: string) => t.length > 0)
    );
  }

  private stopDownSyncPolling() {
    this.downSyncInProgress = false;
  }

  // status of the automatic BenID download (null when MMU-API does not support it)
  autoTopUp: any = null;

  get autoTopUpState(): 'OK' | 'WAITING' | 'ACTION' | null {
    if (!this.autoTopUp?.enabled) {
      return null;
    }
    if (this.autoTopUp.centralConnection !== 'CONNECTED') {
      return 'ACTION';
    }
    return this.autoTopUp.lastError ? 'WAITING' : 'OK';
  }

  loadAutoTopUpStatus() {
    this.centralAuthService.getStatus().subscribe({
      next: (res: any) =>
        (this.autoTopUp = this.centralAuthService.parseStatus(res)),
      error: () => (this.autoTopUp = null),
    });
  }

  onTabChange(event: { label?: string } | any) {
    // the panel is loaded once on open; refresh it each time its tab is shown
    const label = event?.label ?? event?.tab?.textLabel;
    if (this.autoTopUp && label === 'Generate BeneficiaryID') {
      this.loadAutoTopUpStatus();
    }
  }

  reconnectToCentral() {
    // the Data Sync login reconnects the automatic BenID download
    sessionStorage.removeItem('serverKey');
    this.router.navigate(['datasync/sync-login']);
  }

  checkBenIDAvailability() {
    this.dataSyncService
      .checkBenIDAvailability()
      .subscribe((benIDResponse: any) => {
        if (benIDResponse) {
          this.benID_Count = benIDResponse.data.response;
          // keep the automatic download panel on the same count
          if (this.autoTopUp) {
            this.loadAutoTopUpStatus();
          }
        } else {
          this.confirmationService.alert('No benID available. Generate benIDs');
        }
      });
  }
  get benIDsRange() {
    return this.generateBenIDForm.controls['benID_Range'].value;
  }
  generateBenID(benID: any) {
    const serviceLineDetails: any =
      this.sessionstorage.getItem('serviceLineDetails');
    const vanID = JSON.parse(serviceLineDetails).vanID;
    if (this.benID_Count > 5000) {
      this.confirmationService.alert(
        "Couldn't able to generate benIDs, count should be less than 5000"
      );
    } else {
      const reqObj = {
        vanID: vanID,
        benIDRequired: parseInt(benID),
      };
      this.dataSyncService.generateBenIDs(reqObj).subscribe(res => {
        if (res) {
          this.checkBenIDAvailability();
          this.generateBenIDForm.controls['benID_Range'].reset();
        }
      });
    }
  }
  inventoryFailedMasterList: any;
  inventorySyncDataDownload() {
    this.inventoryFailedMasterList = undefined;
    this.progressValue = 0;
    this.confirmationService
      .confirm('info', 'Confirm to download data')
      .subscribe(result => {
        if (result) {
          this.startRun(
            'INVENTORY',
            () => undefined,
            run => {
              if (run.outcome === 'SUCCESS') {
                this.confirmationService.alert(
                  'Inventory data downloaded',
                  'success'
                );
              } else {
                this.confirmationService.alert(
                  'Inventory download did not finish. ' + this.runProblem(run),
                  'error'
                );
              }
            }
          );
        }
      });
  }
}
