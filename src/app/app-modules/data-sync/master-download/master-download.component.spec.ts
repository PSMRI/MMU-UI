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

import { waitForAsync, ComponentFixture, TestBed } from '@angular/core/testing';

import { Router } from '@angular/router';
import { of } from 'rxjs';
import { SessionStorageService } from 'Common-UI/v2/registrar/services/session-storage.service';
import { ZardDialogRef } from 'Common-UI/v2/ui/dialog';
import { ConfirmationService } from '../../core/services/confirmation.service';
import { DataSyncService } from '../shared/service/data-sync.service';
import { MasterDownloadComponent } from './master-download.component';

describe('MasterDownloadComponent', () => {
  let component: MasterDownloadComponent;
  let fixture: ComponentFixture<MasterDownloadComponent>;

  let dataSync: jasmine.SpyObj<DataSyncService>;

  beforeEach(waitForAsync(() => {
    dataSync = jasmine.createSpyObj('DataSyncService', [
      'getVanDetailsForMasterDownload',
    ]);
    dataSync.getVanDetailsForMasterDownload.and.returnValue(
      of({ statusCode: 200, data: { vanID: 12, vehicalNo: 'AS01' } }) as any
    );
    TestBed.configureTestingModule({
      imports: [MasterDownloadComponent],
      providers: [
        {
          provide: Router,
          useValue: jasmine.createSpyObj('Router', ['navigate']),
        },
        { provide: ZardDialogRef, useValue: { close: () => undefined } },
        {
          provide: ConfirmationService,
          useValue: jasmine.createSpyObj('ConfirmationService', [
            'confirm',
            'alert',
          ]),
        },
        {
          provide: SessionStorageService,
          useValue: jasmine.createSpyObj('SessionStorageService', ['getItem']),
        },
      ],
    })
      .overrideComponent(MasterDownloadComponent, {
        set: { providers: [{ provide: DataSyncService, useValue: dataSync }] },
      })
      .compileComponents();
  }));

  beforeEach(() => {
    fixture = TestBed.createComponent(MasterDownloadComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('reads the van of this laptop when it opens', () => {
    expect(component.vanID).toBe(12);
    expect(component.showVanDetails).toBeTrue();
  });
});
