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

import { of } from 'rxjs';
import { WorklistComponent } from './worklist.component';

describe('Pharmacist worklist: data-access log', () => {
  const beneficiary = { beneficiaryID: 'B1', beneficiaryRegID: 7 };

  function open(confirmed: boolean, opened: boolean) {
    const component: any = Object.create(WorklistComponent.prototype);
    component.currentLanguageSet = { alerts: { info: {} } };
    component.confirmationService = { confirm: () => of(confirmed) };
    component.inventoryService = { moveToInventory: () => opened };
    component.accessLog = jasmine.createSpyObj('AccessLogService', [
      'record',
      'flush',
    ]);
    component.loadPharmaPage(beneficiary);
    return component.accessLog;
  }

  it('logs the patient opened in Inventory and sends it before leaving', () => {
    const accessLog = open(true, true);
    expect(accessLog.record).toHaveBeenCalledOnceWith(
      'VIEW',
      'PHARMACIST_WORKLIST',
      7
    );
    expect(accessLog.flush).toHaveBeenCalledTimes(1);
  });

  it('logs nothing when cancelled or when no facility is mapped', () => {
    expect(open(false, true).record).not.toHaveBeenCalled();
    expect(open(true, false).record).not.toHaveBeenCalled();
  });
});
