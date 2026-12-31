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
  DoCheck,
  OnDestroy,
  inject,
  Input,
} from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { BeneficiaryDetailsService } from '../../services/beneficiary-details.service';
import { HttpServiceService } from '../../services/http-service.service';
import { SetLanguageComponent } from '../set-language.component';
import { SessionStorageService } from 'Common-UI/v2/registrar/services/session-storage.service';
import { NgIf, NgFor, NgTemplateOutlet, DatePipe } from '@angular/common';
import { cardImports } from 'Common-UI/v2/ui/card';
import { ZardSkeletonComponent } from 'Common-UI/v2/ui/skeleton';
import {
  AccessLogService,
  AccessScreen,
  ConsentButtonComponent,
} from 'Common-UI/v2/consent/public-api';

@Component({
  selector: 'app-beneficiary-details',
  templateUrl: './beneficiary-details.component.html',
  standalone: true,
  imports: [
    NgIf,
    NgFor,
    NgTemplateOutlet,
    DatePipe,
    ...cardImports,
    ZardSkeletonComponent,
    ConsentButtonComponent,
  ],
})
export class BeneficiaryDetailsComponent implements OnInit, DoCheck, OnDestroy {
  private readonly accessLog = inject(AccessLogService);
  /** Screen this header is on, for the data-access log. */
  @Input() accessScreen: AccessScreen = 'PATIENT_WORKAREA';
  beneficiary: any;
  beneficiaryRegID: any = null;
  readonly skeletonRows = [0, 1, 2, 3, 4, 5, 6];
  today: any;
  beneficiaryDetailsSubscription: any;
  current_language_set: any;

  constructor(
    private router: Router,
    private route: ActivatedRoute,
    public httpServiceService: HttpServiceService,
    readonly sessionstorage: SessionStorageService,
    private beneficiaryDetailsService: BeneficiaryDetailsService
  ) {}

  ngOnInit() {
    const benFlowID: any = this.sessionstorage.getItem('benFlowID');
    this.assignSelectedLanguage();
    this.today = new Date();
    this.route.params.subscribe(param => {
      this.beneficiaryRegID = param['beneficiaryRegID'];
      // From the route: beneficiaryDetails$ first replays the patient opened before.
      this.accessLog.record(
        'VIEW',
        this.accessScreen,
        param['beneficiaryRegID']
      );
      this.beneficiaryDetailsService.getBeneficiaryDetails(
        param['beneficiaryRegID'],
        benFlowID
      );
      this.beneficiaryDetailsSubscription =
        this.beneficiaryDetailsService.beneficiaryDetails$.subscribe(res => {
          if (res !== null) {
            this.beneficiary = res;
            if (res.serviceDate) {
              this.today = res.serviceDate;
            }
          }
        });

      this.beneficiaryDetailsService
        .getBeneficiaryImage(param['beneficiaryRegID'])
        .subscribe((data: any) => {
          const benImage = data?.data?.benImage ?? data?.benImage;
          if (benImage) {
            this.beneficiary.benImage = benImage;
          }
        });
    });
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
    if (this.beneficiaryDetailsSubscription)
      this.beneficiaryDetailsSubscription.unsubscribe();
  }
}
