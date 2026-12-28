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
import { Subscription } from 'rxjs';
import { NgClass, NgIf } from '@angular/common';
import { Component, OnDestroy, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideCircleAlert,
  lucideCloudCheck,
  lucideCloudUpload,
  lucideRefreshCw,
  lucideWifiOff,
} from '@ng-icons/lucide';
import { SyncSummary } from '../model/sync.models';
import { SyncStatusService } from '../service/sync-status.service';

/**
 * Small sync state for the app header, shown to users with the Data Sync role:
 * syncing, how much is waiting, or all sent. Opens the Data Sync page. Not shown
 * on a central server, which has nothing to upload.
 */
@Component({
  standalone: true,
  selector: 'app-sync-indicator',
  imports: [NgIf, NgClass, NgIcon, RouterLink],
  viewProviders: [
    provideIcons({
      lucideCircleAlert,
      lucideCloudCheck,
      lucideCloudUpload,
      lucideRefreshCw,
      lucideWifiOff,
    }),
  ],
  template: `
    <a
      *ngIf="summary && summary.van !== false"
      id="syncIndicator"
      [routerLink]="'/datasync/workarea'"
      class="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm no-underline hover:bg-muted"
      [ngClass]="tone"
      [attr.title]="title">
      <ng-icon
        [name]="icon"
        size="16"
        [class.animate-spin]="state === 'RUNNING'">
      </ng-icon>
      <span>{{ label }}</span>
    </a>
  `,
})
export class SyncIndicatorComponent implements OnInit, OnDestroy {
  static readonly RUNNING_INTERVAL_MS = 10000;
  static readonly IDLE_INTERVAL_MS = 60000;

  summary: SyncSummary | null = null;
  stale = false;
  private timer: any = null;
  private destroyed = false;
  private runChanges: Subscription | null = null;

  constructor(private syncStatusService: SyncStatusService) {}

  ngOnInit() {
    this.load();
    // the Data Sync page reads the status every few seconds: when it sees a run
    // start or end, read the summary now instead of waiting for the next turn
    this.runChanges = this.syncStatusService.runChanges().subscribe(() => {
      clearTimeout(this.timer);
      this.load();
    });
  }

  ngOnDestroy() {
    this.destroyed = true;
    clearTimeout(this.timer);
    this.runChanges?.unsubscribe();
  }

  private load() {
    if (typeof document !== 'undefined' && document.hidden) {
      this.schedule(SyncIndicatorComponent.RUNNING_INTERVAL_MS);
      return;
    }
    this.syncStatusService.summary().subscribe(summary => {
      if (summary) {
        this.summary = summary;
      }
      // after a failed read the last answer may no longer be true
      this.stale = !summary;
      this.schedule(
        this.summary?.running
          ? SyncIndicatorComponent.RUNNING_INTERVAL_MS
          : SyncIndicatorComponent.IDLE_INTERVAL_MS
      );
    });
  }

  private schedule(delayMs: number) {
    if (!this.destroyed) {
      this.timer = setTimeout(() => this.load(), delayMs);
    }
  }

  get waiting(): number {
    return (
      (this.summary?.pendingRecords ?? 0) +
      (this.summary?.pendingDocuments ?? 0)
    );
  }

  get state():
    | 'UNKNOWN'
    | 'RUNNING'
    | 'OFFLINE'
    | 'WAITING'
    | 'ATTENTION'
    | 'CLEAR' {
    if (this.stale) {
      return 'UNKNOWN';
    }
    if (this.summary?.running) {
      return 'RUNNING';
    }
    if (this.waiting > 0) {
      return this.summary?.online === false ? 'OFFLINE' : 'WAITING';
    }
    return (this.summary?.needsAttention ?? 0) > 0 ? 'ATTENTION' : 'CLEAR';
  }

  get label(): string {
    switch (this.state) {
      case 'UNKNOWN':
        return 'Sync status unknown';
      case 'RUNNING':
        return 'Syncing';
      case 'OFFLINE':
      case 'WAITING':
        return this.waiting + ' waiting';
      case 'ATTENTION':
        return this.summary?.needsAttention + ' need attention';
      default:
        return 'Synced';
    }
  }

  get icon(): string {
    switch (this.state) {
      case 'UNKNOWN':
        return 'lucideCircleAlert';
      case 'RUNNING':
        return 'lucideRefreshCw';
      case 'OFFLINE':
        return 'lucideWifiOff';
      case 'WAITING':
        return 'lucideCloudUpload';
      case 'ATTENTION':
        return 'lucideCircleAlert';
      default:
        return 'lucideCloudCheck';
    }
  }

  get tone(): string {
    switch (this.state) {
      case 'UNKNOWN':
        return 'text-muted-foreground';
      case 'ATTENTION':
        return 'text-destructive';
      case 'CLEAR':
        return 'text-success';
      case 'RUNNING':
        return 'text-primary';
      default:
        return 'text-foreground';
    }
  }

  get title(): string {
    switch (this.state) {
      case 'UNKNOWN':
        return 'The sync status could not be read from the server on this laptop';
      case 'RUNNING':
        return 'Data is being sent to the central server';
      case 'OFFLINE':
        return 'Waiting for internet to send data to the central server';
      case 'WAITING':
        return 'Data is waiting to go to the central server';
      case 'ATTENTION':
        return 'Some records or documents did not go through';
      default:
        return 'Everything on this laptop is on the central server';
    }
  }
}
