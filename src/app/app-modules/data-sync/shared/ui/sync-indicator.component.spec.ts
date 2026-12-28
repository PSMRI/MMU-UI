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
  ComponentFixture,
  TestBed,
  fakeAsync,
  tick,
} from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import { SyncStatusService } from '../service/sync-status.service';
import { SyncIndicatorComponent } from './sync-indicator.component';

describe('SyncIndicatorComponent', () => {
  let fixture: ComponentFixture<SyncIndicatorComponent>;
  let sync: jasmine.SpyObj<SyncStatusService>;
  let runChanges: Subject<void>;

  const summary = (over: any) =>
    Object.assign(
      {
        running: false,
        pendingRecords: 0,
        pendingDocuments: 0,
        needsAttention: 0,
        connection: 'CONNECTED',
        autoEnabled: true,
        online: true,
      },
      over
    );
  const text = () => fixture.nativeElement.textContent.trim();

  beforeEach(() => {
    runChanges = new Subject<void>();
    sync = jasmine.createSpyObj('SyncStatusService', ['summary', 'runChanges']);
    sync.runChanges.and.returnValue(runChanges.asObservable());
    TestBed.configureTestingModule({
      imports: [SyncIndicatorComponent],
      providers: [
        provideRouter([]),
        { provide: SyncStatusService, useValue: sync },
      ],
    });
  });

  it('is not shown on a central server', fakeAsync(() => {
    sync.summary.and.returnValue(
      of(summary({ van: false, pendingRecords: 2962435 }) as any)
    );
    fixture = TestBed.createComponent(SyncIndicatorComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#syncIndicator')).toBeNull();
    fixture.destroy();
  }));

  it('is shown on a van, and where the server does not say', fakeAsync(() => {
    sync.summary.and.returnValue(
      of(summary({ van: true, pendingRecords: 5 }) as any)
    );
    fixture = TestBed.createComponent(SyncIndicatorComponent);
    fixture.detectChanges();
    expect(text()).toContain('5 waiting');
    fixture.destroy();
  }));

  it('reads the summary again as soon as a run starts or ends', fakeAsync(() => {
    sync.summary.and.returnValue(of(summary({ pendingRecords: 5 }) as any));
    fixture = TestBed.createComponent(SyncIndicatorComponent);
    fixture.detectChanges();
    expect(text()).toContain('5 waiting');

    sync.summary.and.returnValue(of(summary({ needsAttention: 2 }) as any));
    runChanges.next();
    fixture.detectChanges();

    expect(sync.summary).toHaveBeenCalledTimes(2);
    expect(text()).toContain('2 need attention');
    fixture.destroy();
    tick(SyncIndicatorComponent.IDLE_INTERVAL_MS);
  }));
});
