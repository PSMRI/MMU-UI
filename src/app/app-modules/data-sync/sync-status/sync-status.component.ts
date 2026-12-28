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
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { Component, DoCheck, OnDestroy, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideChevronDown,
  lucideChevronRight,
  lucideCircleAlert,
  lucideCircleCheckBig,
  lucideHourglass,
  lucideRefreshCw,
  lucideSquareMinus,
  lucideWifiOff,
} from '@ng-icons/lucide';
import { Subscription } from 'rxjs';
import { SessionStorageService } from 'Common-UI/v2/registrar/services/session-storage.service';
import { ZardButtonComponent } from 'Common-UI/v2/ui/button';
import { cardImports } from 'Common-UI/v2/ui/card';
import {
  ZardTableBodyComponent,
  ZardTableCellComponent,
  ZardTableComponent,
  ZardTableHeadComponent,
  ZardTableHeaderComponent,
  ZardTableRowComponent,
} from 'Common-UI/v2/ui/table';
import { SetLanguageComponent } from '../../core/components/set-language.component';
import { HttpServiceService } from '../../core/services/http-service.service';
import { ConfirmationService } from '../../core/services/confirmation.service';
import {
  SyncAttentionRow,
  SyncItemStatus,
  SyncRun,
  SyncSection,
  SyncStatus,
} from '../shared/model/sync.models';
import { SyncStatusService } from '../shared/service/sync-status.service';
import { SyncProgressBarComponent } from '../shared/ui/sync-progress-bar.component';
import { nextStep } from '../shared/utility/sync-next-step';

type Headline = 'RUNNING' | 'LOGIN' | 'WAITING' | 'ATTENTION' | 'CLEAR';

/**
 * The upload from this laptop to the central server: what is waiting, the run
 * that is active with its sections and tables, what did not go through, and
 * the last runs. The run itself happens on the laptop's server; this page only
 * starts it and shows it.
 */
@Component({
  standalone: true,
  selector: 'app-sync-status',
  templateUrl: './sync-status.component.html',
  imports: [
    NgIf,
    NgFor,
    DatePipe,
    NgIcon,
    ZardButtonComponent,
    ...cardImports,
    ZardTableComponent,
    ZardTableHeaderComponent,
    ZardTableBodyComponent,
    ZardTableRowComponent,
    ZardTableHeadComponent,
    ZardTableCellComponent,
    SyncProgressBarComponent,
  ],
  viewProviders: [
    provideIcons({
      lucideChevronDown,
      lucideChevronRight,
      lucideCircleAlert,
      lucideCircleCheckBig,
      lucideHourglass,
      lucideRefreshCw,
      lucideSquareMinus,
      lucideWifiOff,
    }),
  ],
})
export class SyncStatusComponent implements OnInit, DoCheck, OnDestroy {
  current_language_set: any;
  status: SyncStatus | null = null;
  attention: SyncAttentionRow[] = [];
  history: SyncRun[] = [];
  /** a past run opened from the history, shown with its sections */
  openedRun: SyncRun | null = null;
  starting = false;

  private readonly openSections = new Set<string>();
  private subscription: Subscription | null = null;
  private lastRunId: number | null | undefined = undefined;
  /** the last read of what needs attention or of the history did not work; it is tried again */
  private listsFailed = false;
  private wasRunning = false;

  constructor(
    private syncStatusService: SyncStatusService,
    private confirmationService: ConfirmationService,
    private sessionstorage: SessionStorageService,
    private router: Router,
    private httpServiceService: HttpServiceService
  ) {}

  ngDoCheck() {
    this.assignSelectedLanguage();
  }

  assignSelectedLanguage() {
    const getLanguageJson = new SetLanguageComponent(this.httpServiceService);
    getLanguageJson.setLanguage();
    this.current_language_set = getLanguageJson.currentLanguageObject;
  }

  ngOnInit() {
    this.subscription = this.syncStatusService.watch().subscribe(status => {
      this.status = status;
      if (!status || status.van === false) {
        return;
      }
      const running = !!status.run;
      const finishedId = status.lastRun?.id ?? null;
      // on the first status, when a run has ended, and again after a read that failed
      if (
        this.lastRunId === undefined ||
        (this.wasRunning && !running) ||
        finishedId !== this.lastRunId ||
        this.listsFailed
      ) {
        this.loadAttention();
        this.loadHistory();
      }
      this.wasRunning = running;
      this.lastRunId = finishedId;
    });
  }

  ngOnDestroy() {
    this.subscription?.unsubscribe();
  }

  // ----------------------------------------------------------------- state

  /** The run to show: the active one, else the last one that finished. */
  get run(): SyncRun | null {
    return this.status?.run ?? this.status?.lastRun ?? null;
  }

  get running(): boolean {
    return !!this.status?.run;
  }

  /** This server is a central server: nothing is uploaded from it. */
  get notAVan(): boolean {
    return this.status?.van === false;
  }

  /** A download from central is running; it is shown under its own tab and cannot be stopped. */
  get downloadRunning(): boolean {
    return !!this.status?.run && this.status.run.scope !== 'UPLOAD';
  }

  /** Records and documents the central server accepted. */
  sent(run: { done: number; rejected: number }): number {
    return Math.max(0, run.done - run.rejected);
  }

  /** Upload runs show sections; a download run is shown by Get from central. */
  get uploadRun(): SyncRun | null {
    const run = this.run;
    return run && run.scope === 'UPLOAD' ? run : null;
  }

  get waiting(): number {
    return (
      (this.status?.pending?.records ?? 0) +
      (this.status?.pending?.documents ?? 0)
    );
  }

  /**
   * A central login is needed before a run can start: the laptop keeps no
   * usable central connection and nobody has logged in to Data Sync in this
   * browser session.
   */
  get loginNeeded(): boolean {
    if (!this.status) {
      return false;
    }
    const connected = this.status.connection.state === 'CONNECTED';
    return !connected && !this.sessionstorage.getItem('serverKey');
  }

  get headline(): Headline | null {
    if (!this.status) {
      return null;
    }
    if (this.running) {
      return 'RUNNING';
    }
    if (this.loginNeeded) {
      return 'LOGIN';
    }
    if (this.waiting > 0) {
      return 'WAITING';
    }
    return (this.status.pending?.needsAttention ?? 0) > 0
      ? 'ATTENTION'
      : 'CLEAR';
  }

  get automatic(): boolean {
    return !!this.status?.auto?.enabled;
  }

  get offline(): boolean {
    return this.status?.auto?.online === false;
  }

  waitingText(): string {
    const records = this.status?.pending?.records ?? 0;
    const documents = this.status?.pending?.documents ?? 0;
    const parts: string[] = [];
    if (records > 0) {
      parts.push(records + (records === 1 ? ' record' : ' records'));
    }
    if (documents > 0) {
      parts.push(documents + (documents === 1 ? ' document' : ' documents'));
    }
    return parts.join(' and ');
  }

  startedText(run: SyncRun): string {
    switch (run.trigger) {
      case 'ONLINE':
        return 'Started automatically when the laptop came online';
      case 'SCHEDULE':
        return 'Started automatically';
      case 'LOGIN':
        return 'Started automatically after login';
      default:
        return 'Started by ' + (run.startedBy || 'a user');
    }
  }

  outcomeText(run: SyncRun): string {
    switch (run.outcome) {
      case 'RUNNING':
        return 'Running';
      case 'SUCCESS':
        return run.total > 0 ? 'Finished' : 'Finished, nothing to send';
      case 'PARTIAL':
        return 'Finished, but some did not go through';
      case 'INTERRUPTED':
        return (
          'Stopped: ' + (run.message || 'the central server did not answer')
        );
      case 'CANCELLED':
        return 'Stopped by a user';
      default:
        return 'Did not finish: ' + (run.message || 'an error occurred');
    }
  }

  scopeText(run: SyncRun): string {
    switch (run.scope) {
      case 'UPLOAD':
        return 'Upload';
      case 'NIKSHAY_FAILED':
        return 'Ni-kshay failed list';
      case 'INVENTORY':
        return 'Inventory download';
      case 'MASTERS':
        return 'Masters download';
      default:
        return 'Down sync from central';
    }
  }

  // -------------------------------------------------------------- sections

  sectionName(section: SyncSection): string {
    return section.name || section.step;
  }

  sectionKey(run: SyncRun, section: SyncSection): string {
    return run.id + '|' + section.step + '|' + (section.name ?? '');
  }

  isOpen(run: SyncRun, section: SyncSection): boolean {
    return this.openSections.has(this.sectionKey(run, section));
  }

  toggle(run: SyncRun, section: SyncSection) {
    if (this.visibleTables(section).length === 0) {
      return;
    }
    const key = this.sectionKey(run, section);
    if (this.openSections.has(key)) {
      this.openSections.delete(key);
    } else {
      this.openSections.add(key);
    }
  }

  /** Sections with nothing to send are left out of a run. */
  visibleSections(run: SyncRun | null): SyncSection[] {
    return (run?.sections ?? []).filter(s => s.status !== 'SKIPPED');
  }

  /** Tables with nothing to send are left out of an opened section. */
  visibleTables(section: SyncSection) {
    return (section.tables ?? []).filter(t => t.status !== 'SKIPPED');
  }

  statusText(status: SyncItemStatus, rejected: number): string {
    switch (status) {
      case 'PENDING':
        return 'Waiting';
      case 'RUNNING':
        return 'Sending';
      case 'DONE':
        return 'Done';
      case 'SKIPPED':
        return 'Nothing to send';
      case 'PARTIAL':
        return 'Done, ' + rejected + ' failed';
      default:
        return rejected > 0 ? rejected + ' failed' : 'Not sent';
    }
  }

  /** Records and documents that did not go through, over every table and reason. */
  get attentionTotal(): number {
    return this.attention.reduce((sum, row) => sum + (row.failedRows || 0), 0);
  }

  nextStep(row: SyncAttentionRow): string {
    return nextStep(row);
  }

  trackSection = (_: number, section: SyncSection) =>
    section.step + '|' + section.name;

  // --------------------------------------------------------------- actions

  syncNow() {
    this.starting = true;
    this.syncStatusService.start('UPLOAD').subscribe({
      next: (res: any) => {
        this.starting = false;
        if (res?.statusCode !== 200) {
          this.confirmationService.alert(
            res?.errorMessage || 'Sync could not be started',
            'error'
          );
        }
        this.syncStatusService.refresh();
      },
      error: () => {
        this.starting = false;
        this.confirmationService.alert(
          'Sync could not be started: the server on this laptop did not answer',
          'error'
        );
      },
    });
  }

  stop() {
    this.syncStatusService.cancel().subscribe({
      next: (res: any) => {
        const answer = this.syncStatusService.parse<{ cancelled: boolean }>(
          res
        );
        if (!answer?.cancelled) {
          this.confirmationService.alert(
            res?.errorMessage || 'The sync could not be stopped',
            'error'
          );
        }
        this.syncStatusService.refresh();
      },
      error: () =>
        this.confirmationService.alert(
          'The sync could not be stopped: the server on this laptop did not answer',
          'error'
        ),
    });
  }

  login() {
    sessionStorage.removeItem('serverKey');
    this.router.navigate(['datasync/sync-login']);
  }

  loadAttention() {
    this.syncStatusService.attention().subscribe(rows => {
      // a failed read keeps what is shown and is tried again with the next status
      if (rows) {
        this.attention = rows;
      }
      this.listsFailed = !rows;
    });
  }

  loadHistory() {
    this.syncStatusService.runs(10).subscribe(runs => {
      if (runs) {
        this.history = runs;
      } else {
        this.listsFailed = true;
      }
    });
  }

  openRun(run: SyncRun) {
    if (this.openedRun?.id === run.id) {
      this.openedRun = null;
      return;
    }
    this.syncStatusService
      .run(run.id)
      .subscribe(full => (this.openedRun = full));
  }
}
