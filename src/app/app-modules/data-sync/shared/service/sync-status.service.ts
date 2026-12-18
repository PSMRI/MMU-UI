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
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, Subject, Subscription, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { SessionStorageService } from 'Common-UI/v2/registrar/services/session-storage.service';
import { environment } from 'src/environments/environment';
import {
  SyncAttentionRow,
  SyncRun,
  SyncScope,
  SyncStatus,
  SyncSummary,
} from '../model/sync.models';

/**
 * Data sync runs on the laptop's server as a background job. This service starts
 * a run and reads its progress; closing the page does not stop the run.
 *
 * While at least one screen is watching, the status is read every 2 seconds
 * during a run and every 30 seconds otherwise. Nothing is read while the
 * browser tab is hidden.
 */
@Injectable({ providedIn: 'root' })
export class SyncStatusService {
  static readonly RUNNING_INTERVAL_MS = 2000;
  static readonly IDLE_INTERVAL_MS = 30000;

  // status reads happen in the background: no spinner for them
  private readonly quiet = new HttpHeaders({ 'X-Skip-Loader': 'true' });

  private readonly statusSubject = new BehaviorSubject<SyncStatus | null>(null);
  private readonly runChangeSubject = new Subject<void>();
  private lastRunning: boolean | null = null;
  private watchers = 0;
  private timer: any = null;
  private reading: Subscription | null = null;

  constructor(
    private http: HttpClient,
    private sessionstorage: SessionStorageService
  ) {}

  /**
   * The live status. Reading starts with the first subscriber and stops when
   * the last one unsubscribes.
   */
  watch(): Observable<SyncStatus | null> {
    return new Observable<SyncStatus | null>(subscriber => {
      const inner = this.statusSubject.subscribe(subscriber);
      this.watchers++;
      if (this.watchers === 1) {
        this.poll();
      }
      return () => {
        inner.unsubscribe();
        this.watchers--;
        if (this.watchers === 0) {
          this.stop();
        }
      };
    });
  }

  /** Tells when a watched status shows that a run has started or ended. */
  runChanges(): Observable<void> {
    return this.runChangeSubject.asObservable();
  }

  /** Reads the status now, for example right after starting a run. */
  refresh() {
    if (this.watchers > 0) {
      this.stop();
      this.poll();
    }
  }

  private stop() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    // a read still on its way would put an older status over a newer one
    this.reading?.unsubscribe();
    this.reading = null;
  }

  private poll() {
    if (typeof document !== 'undefined' && document.hidden) {
      this.schedule(SyncStatusService.RUNNING_INTERVAL_MS);
      return;
    }
    this.reading = this.http
      .get(environment.syncStatusUrl, { headers: this.quiet })
      .pipe(
        map(res => this.parse<SyncStatus>(res)),
        catchError(() => of(null))
      )
      .subscribe(status => {
        if (status) {
          this.statusSubject.next(status);
        }
        const running = !!this.statusSubject.value?.run;
        if (status) {
          if (this.lastRunning !== null && running !== this.lastRunning) {
            this.runChangeSubject.next();
          }
          this.lastRunning = running;
        }
        this.schedule(
          running
            ? SyncStatusService.RUNNING_INTERVAL_MS
            : SyncStatusService.IDLE_INTERVAL_MS
        );
      });
  }

  private schedule(delayMs: number) {
    this.stop();
    if (this.watchers > 0) {
      this.timer = setTimeout(() => this.poll(), delayMs);
    }
  }

  /**
   * Starts a run in the background. The answer is the server's envelope:
   * statusCode 200 with the run id, or an errorMessage saying why it did not
   * start.
   */
  start(scope: SyncScope): Observable<any> {
    let vanID: number | null = null;
    try {
      vanID =
        JSON.parse(this.sessionstorage.getItem('serviceLineDetails') ?? '{}')
          ?.vanID ?? null;
    } catch {
      vanID = null;
    }
    return this.http.post(environment.syncStartUrl, {
      scope,
      vanID,
      user: this.sessionstorage.getItem('userName'),
    });
  }

  cancel(): Observable<any> {
    return this.http.post(environment.syncCancelUrl, null);
  }

  summary(): Observable<SyncSummary | null> {
    return this.http
      .get(environment.syncSummaryUrl, { headers: this.quiet })
      .pipe(
        map(res => this.parse<SyncSummary>(res)),
        catchError(() => of(null))
      );
  }

  /** The latest runs, or null when they could not be read. */
  runs(limit = 10): Observable<SyncRun[] | null> {
    return this.http
      .get(`${environment.syncRunsUrl}?limit=${limit}`, { headers: this.quiet })
      .pipe(
        map(res => this.parse<{ runs: SyncRun[] }>(res)?.runs ?? null),
        catchError(() => of(null))
      );
  }

  run(id: number): Observable<SyncRun | null> {
    return this.http
      .get(`${environment.syncRunsUrl}/${id}`, { headers: this.quiet })
      .pipe(
        map(res => this.parse<SyncRun>(res)),
        catchError(() => of(null))
      );
  }

  /** What did not go through, or null when it could not be read. */
  attention(): Observable<SyncAttentionRow[] | null> {
    return this.http
      .get(environment.syncAttentionUrl, { headers: this.quiet })
      .pipe(
        map(res => {
          const data = this.parse<{
            records: SyncAttentionRow[];
            documents: SyncAttentionRow[];
          }>(res);
          return data
            ? [...(data.documents ?? []), ...(data.records ?? [])]
            : null;
        }),
        catchError(() => of(null))
      );
  }

  parse<T>(res: any): T | null {
    if (
      res?.statusCode !== 200 ||
      res?.data === undefined ||
      res?.data === null
    ) {
      return null;
    }
    return typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
  }
}
