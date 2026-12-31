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

import {
  Component,
  OnInit,
  Input,
  OnDestroy,
  DoCheck,
  HostListener,
  ViewContainerRef,
  inject,
} from '@angular/core';
import { AccessLogService } from 'Common-UI/v2/consent/public-api';
import { Location, NgIf } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { ConfirmationService } from '../../../core/services/confirmation.service';
import { DoctorService } from '../../shared/services/doctor.service';
import { PrintPageSelectComponent } from '../../print-page-select/print-page-select.component';
import { SetLanguageComponent } from 'src/app/app-modules/core/components/set-language.component';
import { ZardDialogService } from 'Common-UI/v2/ui/dialog';
import { HttpServiceService } from 'src/app/app-modules/core/services/http-service.service';
import { SessionStorageService } from 'Common-UI/v2/registrar/services/session-storage.service';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideChevronLeft,
  lucideArrowUp,
  lucidePrinter,
  lucideLayoutGrid,
  lucidePencil,
} from '@ng-icons/lucide';
import { ZardButtonComponent } from 'Common-UI/v2/ui/button';
import { tooltipImports } from 'Common-UI/v2/ui/tooltip';
import { CancerDoctorDiagnosisCaseSheetComponent } from './cancer-doctor-diagnosis-case-sheet/cancer-doctor-diagnosis-case-sheet.component';
import { CancerHistoryCaseSheetComponent } from './cancer-history-case-sheet/cancer-history-case-sheet.component';
import { CancerExaminationCaseSheetComponent } from './cancer-examination-case-sheet/cancer-examination-case-sheet.component';

@Component({
  selector: 'app-cancer-case-sheet',
  templateUrl: './cancer-case-sheet.component.html',
  viewProviders: [
    provideIcons({
      lucideChevronLeft,
      lucideArrowUp,
      lucidePrinter,
      lucideLayoutGrid,
      lucidePencil,
    }),
  ],
  imports: [
    NgIf,
    NgIcon,
    ZardButtonComponent,
    ...tooltipImports,
    CancerDoctorDiagnosisCaseSheetComponent,
    CancerHistoryCaseSheetComponent,
    CancerExaminationCaseSheetComponent,
  ],
})
export class CancerCaseSheetComponent implements OnInit, OnDestroy, DoCheck {
  private readonly accessLog = inject(AccessLogService);
  @Input()
  previous: any;

  @Input()
  serviceType: any;

  printPagePreviewSelect = {
    caseSheetHistory: true,
    caseSheetExamination: true,
    caseSheetCovidVaccinationDetails: true,
  };

  visitCategory!: string;
  hideBack: boolean = false;
  getCaseSheetDataVisit: any;
  languageComponent!: SetLanguageComponent;
  currentLanguageSet: any;

  constructor(
    private doctorService: DoctorService,
    private readonly dialog: ZardDialogService,
    private readonly viewContainerRef: ViewContainerRef,
    private location: Location,
    private route: ActivatedRoute,
    private confirmationService: ConfirmationService,
    readonly sessionstorage: SessionStorageService,
    private httpServiceService: HttpServiceService
  ) {}

  ngOnInit() {
    this.fetchLanguageResponse();
    const dataStore = this.route.snapshot.params['printablePage'] || 'previous';
    let caseSheetRequest;
    if (dataStore === 'current') {
      caseSheetRequest = {
        VisitCategory: this.sessionstorage.getItem('caseSheetVisitCategory'),
        benFlowID: this.sessionstorage.getItem('caseSheetBenFlowID'),
        benVisitID: this.sessionstorage.getItem('caseSheetVisitID'),
        beneficiaryRegID: this.sessionstorage.getItem(
          'caseSheetBeneficiaryRegID'
        ),
        visitCode: this.sessionstorage.getItem('visitCode'),
      };
      this.getCaseSheetDataVisit = {
        benVisitID: this.sessionstorage.getItem('caseSheetVisitID'),
        benRegID: this.sessionstorage.getItem('caseSheetBeneficiaryRegID'),
        benFlowID: this.sessionstorage.getItem('caseSheetBenFlowID'),
      };
      this.visitCategory = this.sessionstorage.getItem(
        'caseSheetVisitCategory'
      ) as string;
      this.getCurrentRole();
      this.getCaseSheetData(caseSheetRequest);
    }
    if (dataStore === 'previous') {
      this.hideBack = true;
      caseSheetRequest = {
        VisitCategory: this.sessionstorage.getItem(
          'previousCaseSheetVisitCategory'
        ),
        benFlowID: this.sessionstorage.getItem('previousCaseSheetBenFlowID'),
        beneficiaryRegID: this.sessionstorage.getItem(
          'previousCaseSheetBeneficiaryRegID'
        ),
        visitCode: this.sessionstorage.getItem('previousCaseSheetVisitCode'),
      };
      this.getCaseSheetDataVisit = {
        benVisitID: this.sessionstorage.getItem('previousCaseSheetVisitID'),
        benRegID: this.sessionstorage.getItem(
          'previousCaseSheetBeneficiaryRegID'
        ),
        benFlowID: this.sessionstorage.getItem('previousCaseSheetBenFlowID'),
      };
      this.visitCategory = this.sessionstorage.getItem(
        'previousCaseSheetVisitCategory'
      ) as string;
      this.getCurrentRole();
      this.getCaseSheetData(caseSheetRequest);
    }
  }

  assignSelectedLanguage() {
    const getLanguageJson = new SetLanguageComponent(this.httpServiceService);
    getLanguageJson.setLanguage();
    this.currentLanguageSet = getLanguageJson.currentLanguageObject;
  }
  ngOnDestroy() {
    if (this.caseSheetSubs) this.caseSheetSubs.unsubscribe();
  }

  oncologistRemarks: any;
  getCurrentRole() {
    const currentRole = this.sessionstorage.getItem('currentRole');
    if (currentRole && currentRole === 'Oncologist') {
      this.oncologistRemarks = true;
    }
  }

  caseSheetData: any;
  caseSheetDiagnosisData: any;
  caseSheetSubs: any;

  /** The patient whose case sheet is open, for the data-access log. */
  private caseSheetRegId: any;

  getCaseSheetData(caseSheetRequest: any) {
    this.caseSheetRegId = caseSheetRequest.beneficiaryRegID;
    if (this.serviceType === 'TM') {
      this.getTMCasesheetData(caseSheetRequest);
    }
    if (this.serviceType === 'MMU') {
      this.getMMUCasesheetData(caseSheetRequest);
    }
  }
  getMMUCasesheetData(caseSheetRequest: any) {
    this.caseSheetSubs = this.doctorService
      .getMMUCasesheetData(caseSheetRequest)
      .subscribe((res: any) => {
        if (res && res.statusCode === 200 && res.data) {
          this.caseSheetData = res.data;
          this.accessLog.record('VIEW', 'CASE_SHEET', this.caseSheetRegId);
          console.log(
            'caseSheetData',
            JSON.stringify(this.caseSheetData, null, 4)
          );
        }
      });
  }
  getTMCasesheetData(caseSheetRequest: any) {
    this.caseSheetSubs = this.doctorService
      .getTMCasesheetData(caseSheetRequest)
      .subscribe((res: any) => {
        if (res && res.statusCode === 200 && res.data) {
          this.caseSheetData = res.data;
          this.accessLog.record('VIEW', 'CASE_SHEET', this.caseSheetRegId);
          console.log(
            'caseSheetData',
            JSON.stringify(this.caseSheetData, null, 4)
          );
        }
      });
  }

  getOncologistRemarks() {
    let value = undefined;
    if (this.caseSheetDiagnosisData?.provisionalDiagnosisOncologist) {
      value = this.caseSheetDiagnosisData.provisionalDiagnosisOncologist;
    }

    this.confirmationService
      .editRemarks(
        this.currentLanguageSet.casesheet.oncologistObservation,
        value
      )
      .subscribe(result => {
        if (result) {
          if (!this.caseSheetDiagnosisData) {
            this.caseSheetDiagnosisData = {};
          }
          result = result.slice(0, result.lastIndexOf('.'));
          this.caseSheetDiagnosisData.provisionalDiagnosisOncologist = result;
          this.saveOncologistRemarks(result);
        }
      });
  }

  saveOncologistRemarks(result: any) {
    this.doctorService
      .postOncologistRemarksforCancerCaseSheet(
        result,
        this.getCaseSheetDataVisit.benVisitID,
        this.getCaseSheetDataVisit.benRegID
      )
      .subscribe((res: any) => {
        if (res.statusCode === 500 || res.statusCode === 5000) {
          this.confirmationService.alert(res.errorMessage, 'error');
        } else if (res.statusCode === 200) {
          this.accessLog.record('EDIT', 'CASE_SHEET', this.caseSheetRegId);
          if (this.caseSheetData?.doctorData) {
            this.caseSheetData = {
              ...this.caseSheetData,
              doctorData: {
                ...this.caseSheetData.doctorData,
                diagnosis: {
                  ...this.caseSheetData.doctorData.diagnosis,
                  provisionalDiagnosisOncologist: result,
                },
              },
            };
          }
          this.confirmationService.alert(res.data.response, 'success');
        }
      });
  }

  selectPrintPage() {
    const mdDialogRef = this.dialog.create<PrintPageSelectComponent, unknown>({
      zContent: PrintPageSelectComponent,
      zWidth: '420px',
      zMaskClosable: true,
      zData: {
        printPagePreviewSelect: this.printPagePreviewSelect,
        visitCategory: this.visitCategory,
      },
      zHideFooter: true,
      zClosable: false,
      zViewContainerRef: this.viewContainerRef,
    });

    mdDialogRef.afterClosed().subscribe(result => {
      if (result) {
        this.printPagePreviewSelect.caseSheetExamination =
          result.caseSheetExamination;
        this.printPagePreviewSelect.caseSheetHistory = result.caseSheetHistory;
        this.printPagePreviewSelect.caseSheetCovidVaccinationDetails =
          result.caseSheetCovidVaccinationDetails;
      }
    });
  }

  /** Fires for the print button and for Ctrl+P alike. */
  @HostListener('window:beforeprint')
  logPrint() {
    if (this.caseSheetData) {
      this.accessLog.record('PRINT', 'CASE_SHEET', this.caseSheetRegId);
    }
  }

  printPage() {
    window.print();
  }

  goToTop() {
    window.scrollTo(0, 0);
  }

  goBack() {
    this.location.back();
  }

  // AV40085804 13/10/2021 Integrating Multilingual Functionality -----Start-----
  ngDoCheck() {
    this.fetchLanguageResponse();
  }

  fetchLanguageResponse() {
    this.languageComponent = new SetLanguageComponent(this.httpServiceService);
    this.languageComponent.setLanguage();
    this.currentLanguageSet = this.languageComponent.currentLanguageObject;
  }
  // -----End------
}
