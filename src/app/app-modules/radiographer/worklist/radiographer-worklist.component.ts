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

import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { TitleCasePipe } from '@angular/common';
import { ZardTableImports } from 'Common-UI/v2/ui/table';
import { Router } from '@angular/router';
import { BeneficiaryWorklistComponent } from 'src/app/app-modules/core/components/beneficiary-worklist/beneficiary-worklist.component';
import { AppHeaderComponent } from '../../core/components/app-header/app-header.component';
import { RadiographerBeneficiaryService } from '../radiographer-beneficiary.service';
import { ConfirmationService } from '../../core/services/confirmation.service';
import { RadiographerBeneficiary } from '../radiographer.models';
import { RadiographerTabsComponent } from '../bulk/radiographer-tabs.component';

/**
 * Beneficiary worklist for the radiographer — the same shared table the
 * Nurse worklist uses, without the role tabs. Columns limited to what
 * stopTb/clinicalAssessment/getBeneficiaries returns. A row opens its upload page.
 */
@Component({
  selector: 'app-radiographer-worklist',
  standalone: true,
  imports: [
    AppHeaderComponent,
    BeneficiaryWorklistComponent,
    RadiographerTabsComponent,
    TitleCasePipe,
    ...ZardTableImports,
  ],
  template: `
    <app-header></app-header>
    <div class="px-6 pt-4">
      <app-radiographer-tabs></app-radiographer-tabs>
    </div>
    <app-beneficiary-worklist
      [data]="beneficiaries"
      [loading]="loading"
      [headers]="headers"
      [searchKeys]="searchKeys"
      [rowTemplate]="row"
      (rowClick)="openUpload($event)"
      (refresh)="load()"></app-beneficiary-worklist>
    <ng-template #row let-row let-sno="sno">
      <td z-table-cell>{{ sno }}</td>
      <td z-table-cell>{{ row.beneficiaryID }}</td>
      <td z-table-cell>{{ row.benName | titlecase }}</td>
      <td z-table-cell>{{ row.genderName }}</td>
      <td z-table-cell>{{ row.age }}</td>
      <td z-table-cell>{{ row.villageName | titlecase }}</td>
      <td z-table-cell>{{ row.preferredPhoneNum }}</td>
    </ng-template>
  `,
})
export class RadiographerWorklistComponent implements OnInit {
  readonly headers = [
    'S.No',
    'Beneficiary ID',
    'Beneficiary Name',
    'Gender',
    'Age',
    'Village',
    'Phone No',
  ];
  readonly searchKeys = [
    'beneficiaryID',
    'benName',
    'genderName',
    'villageName',
    'preferredPhoneNum',
  ];

  beneficiaries: RadiographerBeneficiary[] = [];
  loading = false;
  private worklistSub?: Subscription;
  private destroyRef = inject(DestroyRef);

  constructor(
    private beneficiaryService: RadiographerBeneficiaryService,
    private confirmationService: ConfirmationService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    // A newer Refresh replaces an in-flight load; leaving the page cancels it.
    this.worklistSub?.unsubscribe();
    this.worklistSub = this.beneficiaryService
      .getWorklist()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: rows => {
          this.beneficiaries = rows;
          this.loading = false;
        },
        error: err => {
          this.loading = false;
          this.beneficiaries = [];
          this.confirmationService.alert(
            err?.message && !err?.status
              ? err.message
              : 'Could not load beneficiaries. Please press Refresh to try again.',
            'error'
          );
        },
      });
  }

  openUpload(row: RadiographerBeneficiary): void {
    this.router.navigate(['/radiographer/upload', row.beneficiaryID]);
  }
}
