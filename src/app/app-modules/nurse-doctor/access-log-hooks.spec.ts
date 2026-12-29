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

import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { AccessLogService } from 'Common-UI/v2/consent/public-api';
import { SessionStorageService } from 'Common-UI/v2/registrar/services/session-storage.service';
import { ZardDialogService } from 'Common-UI/v2/ui/dialog';
import { ConfirmationService } from '../core/services/confirmation.service';
import { HttpServiceService } from '../core/services/http-service.service';
import { CancerCaseSheetComponent } from './case-sheet/cancer-case-sheet/cancer-case-sheet.component';
import { GeneralCaseSheetComponent } from './case-sheet/general-case-sheet/general-case-sheet.component';
import { PrescribeTmMedicineComponent } from './case-sheet/prescribe-tm-medicine/prescribe-tm-medicine.component';
import { PrescriptionComponent } from './case-record/general-case-record/prescription/prescription.component';
import { QuickConsultComponent } from './quick-consult/quick-consult.component';
import { DoctorService, NurseService } from './shared/services';
import { WorkareaSubmissionService } from './workarea/workarea-submission.service';

describe('Data-access log hooks (nurse-doctor)', () => {
  let accessLog: jasmine.SpyObj<AccessLogService>;
  let doctorService: any;

  beforeEach(() => {
    spyOn(console, 'log');
    accessLog = jasmine.createSpyObj('AccessLogService', ['record']);
    doctorService = jasmine.createSpyObj('DoctorService', [
      'getMMUCasesheetData',
      'deleteMedicine',
    ]);
    const session: { [key: string]: unknown } = {
      caseSheetBeneficiaryRegID: 33,
      beneficiaryRegID: 44,
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: AccessLogService, useValue: accessLog },
        { provide: DoctorService, useValue: doctorService },
        { provide: NurseService, useValue: {} },
        { provide: ZardDialogService, useValue: {} },
        { provide: ConfirmationService, useValue: {} },
        { provide: Location, useValue: {} },
        {
          provide: HttpServiceService,
          useValue: { currentLangugae$: of({}) },
        },
        {
          provide: SessionStorageService,
          useValue: { getItem: (key: string) => session[key] ?? null },
        },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { params: { printablePage: 'current' } } },
        },
      ],
    });
  });

  [GeneralCaseSheetComponent, CancerCaseSheetComponent].forEach((type: any) => {
    it(`${type.name} logs a loaded case sheet and each print`, () => {
      TestBed.overrideComponent(type, { set: { template: '', imports: [] } });
      const component: any = TestBed.createComponent(type).componentInstance;
      component.serviceType = 'MMU';
      doctorService.getMMUCasesheetData.and.returnValue(
        of({ statusCode: 500 })
      );
      component.ngOnInit();
      window.dispatchEvent(new Event('beforeprint'));
      expect(accessLog.record).not.toHaveBeenCalled();
      doctorService.getMMUCasesheetData.and.returnValue(
        of({ statusCode: 200, data: {} })
      );
      component.ngOnInit();
      expect(accessLog.record).toHaveBeenCalledOnceWith(
        'VIEW',
        'CASE_SHEET',
        33
      );
      // What window.print() and Ctrl+P both fire.
      window.dispatchEvent(new Event('beforeprint'));
      expect(accessLog.record.calls.count()).toBe(2);
      expect(accessLog.record).toHaveBeenCalledWith('PRINT', 'CASE_SHEET', 33);
    });
  });

  [
    { type: PrescribeTmMedicineComponent, screen: 'CASE_SHEET', regId: 33 },
    { type: PrescriptionComponent, screen: 'PATIENT_WORKAREA', regId: 44 },
    { type: QuickConsultComponent, screen: 'PATIENT_WORKAREA', regId: 44 },
  ].forEach(({ type, screen, regId }: any) => {
    it(`${type.name} logs deleting a saved medicine, once deleted`, () => {
      const component: any = Object.create(type.prototype);
      component.accessLog = accessLog;
      component.doctorService = doctorService;
      component.sessionstorage = TestBed.inject(SessionStorageService);
      component.deleteMedicineUI = jasmine.createSpy('deleteMedicineUI');
      doctorService.deleteMedicine.and.returnValue(of({ statusCode: 5000 }));
      component.deleteMedicineBackend(0, 9);
      expect(accessLog.record).not.toHaveBeenCalled();
      doctorService.deleteMedicine.and.returnValue(of({ statusCode: 200 }));
      component.deleteMedicineBackend(0, 9);
      expect(accessLog.record).toHaveBeenCalledOnceWith('EDIT', screen, regId);
      expect(component.deleteMedicineUI).toHaveBeenCalledOnceWith(0);
    });
  });

  it('logs an edit only when the visit was saved', () => {
    const service = TestBed.inject(WorkareaSubmissionService);
    const host: any = {
      beneficiaryRegID: '42',
      checkNurseRequirements: () => true,
      nurseService: {
        postNurseGeneralQCVisitForm: () =>
          of({ statusCode: 5000, errorMessage: 'x' }),
      },
      confirmationService: { alert: () => undefined },
      router: { navigate: () => undefined },
      resetSpinnerandEnableTheSubmitButton: () => undefined,
      onSubmitSuccess: () => undefined,
      removeBeneficiaryDataForNurseVisit: () => undefined,
    };
    service.submitNurseQuickConsultVisitDetails({}, host);
    expect(accessLog.record).not.toHaveBeenCalled();
    host.nurseService.postNurseGeneralQCVisitForm = () =>
      of({ statusCode: 200, data: { response: 'saved' } });
    service.submitNurseQuickConsultVisitDetails({}, host);
    expect(accessLog.record).toHaveBeenCalledOnceWith(
      'EDIT',
      'PATIENT_WORKAREA',
      '42'
    );
  });
});
