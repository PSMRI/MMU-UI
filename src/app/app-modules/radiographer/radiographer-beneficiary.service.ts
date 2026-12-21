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

/**
 * Beneficiaries for the radiographer, from
 * POST {MMU API}/stopTb/clinicalAssessment/getBeneficiaries.
 *
 * Like the Nurse worklist, the whole list is loaded up front (every page for
 * the camp's village) and the shared table searches / pages it in the
 * browser.
 */
import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { EMPTY, Observable, expand, map, of, reduce, throwError } from 'rxjs';
import { SessionStorageService } from 'Common-UI/v2/registrar/services/session-storage.service';
import { environment } from 'src/environments/environment';
import { RadiographerBeneficiary } from './radiographer.models';

/** One beneficiary as returned by getBeneficiaries. */
interface ApiBeneficiary {
  beneficiaryRegID: number;
  beneficiaryID: number;
  beneficiaryName: string;
  age: number;
  gender: string;
  dob: string;
  phoneNo: string | null;
  villageID: number;
  villageName: string;
  registrationDate: string;
  categories: string[];
  symptomatic: boolean;
  hasRiskFactor: boolean;
}

interface ApiPage {
  totalCount: number;
  pageNo: number;
  pageSize: number;
  beneficiaries: ApiBeneficiary[];
}

interface ApiResponse {
  statusCode: number;
  errorMessage?: string;
  data: ApiPage | null;
}

const PAGE_SIZE = 50;

/** "33 years - 4 months", the format the Nurse worklist shows. */
export function formatAgeFromDob(dob: string, today = new Date()): string {
  // "yyyy-mm-dd" is a calendar date: read it in local time, not as UTC midnight.
  const ymd = /^(\d{4})-(\d{2})-(\d{2})/.exec(dob);
  const birth = ymd
    ? new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]))
    : new Date(dob);
  if (isNaN(birth.getTime())) return 'Not Available';
  let months =
    (today.getFullYear() - birth.getFullYear()) * 12 +
    (today.getMonth() - birth.getMonth());
  if (today.getDate() < birth.getDate()) months--;
  if (months < 0) return 'Not Available';
  return `${Math.floor(months / 12)} years - ${months % 12} months`;
}

@Injectable({ providedIn: 'root' })
export class RadiographerBeneficiaryService {
  constructor(
    private http: HttpClient,
    private storage: SessionStorageService
  ) {}

  /** Every beneficiary of the camp's village. */
  getWorklist(): Observable<RadiographerBeneficiary[]> {
    const villageID = this.villageID();
    if (!villageID) {
      return throwError(
        () =>
          new Error(
            'No village selected for this camp. Log in again and pick the service point.'
          )
      );
    }
    return this.fetchPage(villageID, 1).pipe(
      expand(page =>
        page.pageNo * page.pageSize < page.totalCount
          ? this.fetchPage(villageID, page.pageNo + 1)
          : EMPTY
      ),
      reduce(
        (all, page) => all.concat(page.beneficiaries),
        [] as ApiBeneficiary[]
      ),
      map(list => list.map(b => this.toRow(b)))
    );
  }

  /** One beneficiary by Beneficiary ID (exact match). */
  getBeneficiary(
    beneficiaryID: string
  ): Observable<RadiographerBeneficiary | null> {
    const villageID = this.villageID();
    if (!villageID || !/^\d+$/.test(beneficiaryID)) return of(null);
    return this.fetchPage(villageID, 1, Number(beneficiaryID)).pipe(
      map(page => {
        // Only accept the exact beneficiary asked for, never another row.
        const match = page.beneficiaries.find(
          b => String(b.beneficiaryID) === beneficiaryID
        );
        return match ? this.toRow(match) : null;
      })
    );
  }

  private fetchPage(
    villageID: number,
    pageNo: number,
    beneficiaryID?: number
  ): Observable<ApiPage> {
    const url = environment.radiographerBeneficiariesUrl;
    const body = {
      villageID,
      ...(beneficiaryID !== undefined ? { beneficiaryID } : {}),
      pageNo,
      pageSize: PAGE_SIZE,
    };
    return this.http.post<ApiResponse>(url, body).pipe(
      map(res => {
        if (res.statusCode !== 200 || !res.data) {
          throw new Error(res.errorMessage || 'Could not load beneficiaries.');
        }
        return res.data;
      })
    );
  }

  /** Village chosen at service-point selection. */
  private villageID(): number | null {
    try {
      const loc = JSON.parse(this.storage.getItem('locationData') || '{}');
      const id = Number(loc?.subDistrictID);
      return id > 0 ? id : null;
    } catch {
      return null;
    }
  }

  private toRow(b: ApiBeneficiary): RadiographerBeneficiary {
    return {
      beneficiaryRegID: String(b.beneficiaryRegID),
      beneficiaryID: String(b.beneficiaryID),
      benName: b.beneficiaryName || 'Not Available',
      genderName: b.gender || 'Not Available',
      age: b.dob ? formatAgeFromDob(b.dob) : `${b.age} years`,
      dob: b.dob ?? '',
      villageName: b.villageName || 'Not Available',
      preferredPhoneNum: b.phoneNo || 'Not Available',
    };
  }
}
