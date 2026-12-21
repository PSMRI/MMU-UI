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
 * Access rules for the Radiographer pages, based on the role names
 * (`previlegeObj[].roles[].RoleName`) the user holds for the selected service.
 * Designation and screen mappings are not used.
 *
 *  - Any user with the Radiographer role may open the radiographer pages.
 *  - A user whose only role is Radiographer is kept to those pages and lands
 *    on them after service-point selection. Users with other roles too keep
 *    their usual landing page and sections.
 *
 * Client-side only — the backend must also reject other APIs for a
 * radiographer's token.
 */
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SessionStorageService } from 'Common-UI/v2/registrar/services/session-storage.service';

/** Role name (RoleName) used in Admin. */
export const RADIOGRAPHER_ROLE = 'Radiographer';

export const RADIOGRAPHER_HOME = '/radiographer/worklist';

function parse<T>(value: string | null, fallback: T): T {
  try {
    return value ? ((JSON.parse(value) as T) ?? fallback) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Role names the user holds for the selected service (or for any service
 * before one is selected), from the stored login reply. Read from both shapes
 * it uses: `previlegeObj[].roles[].RoleName` and `Previlege[].Role`.
 */
function roleNames(storage: SessionStorageService): string[] {
  const login = parse<any>(storage.getItem('loginDataResponse'), null);
  const serviceName = storage.getItem('serviceName');
  const forService = (name: unknown) => !serviceName || name === serviceName;

  const fromPrivilegeObj = (
    Array.isArray(login?.previlegeObj) ? login.previlegeObj : []
  )
    .filter((p: any) => forService(p?.serviceName))
    .flatMap((p: any) => (Array.isArray(p?.roles) ? p.roles : []))
    .map((r: any) => r?.RoleName ?? r?.roleName);

  const fromPrivilege = (Array.isArray(login?.Previlege) ? login.Previlege : [])
    .filter((p: any) => forService(p?.Service))
    .map((p: any) => p?.Role);

  return [...fromPrivilegeObj, ...fromPrivilege].filter(
    (name): name is string => typeof name === 'string'
  );
}

/** The user holds the Radiographer role for the selected service. */
export function isRadiographer(storage: SessionStorageService): boolean {
  return roleNames(storage).includes(RADIOGRAPHER_ROLE);
}

/** Radiographer is the user's only role for the selected service. */
export function isRadiographerOnly(storage: SessionStorageService): boolean {
  const roles = roleNames(storage);
  return roles.length > 0 && roles.every(r => r === RADIOGRAPHER_ROLE);
}

/**
 * The user finished the service point screen: a van (uploads need its vanID)
 * and a village (the worklist is that village's beneficiaries).
 */
function hasServicePoint(storage: SessionStorageService): boolean {
  const vanID = parse<any>(storage.getItem('serviceLineDetails'), null)?.vanID;
  const villageID = Number(
    parse<any>(storage.getItem('locationData'), null)?.subDistrictID
  );
  return vanID !== null && vanID !== undefined && villageID > 0;
}

/**
 * Only radiographers may open the radiographer pages, and only after picking
 * a service, van and service point — otherwise they are sent back to finish
 * those screens first. Runs after AuthGuard, which checks the session.
 */
export const requireRadiographerGuard: CanActivateFn = () => {
  const storage = inject(SessionStorageService);
  const router = inject(Router);
  if (!isRadiographer(storage) || !storage.getItem('providerServiceID')) {
    return router.createUrlTree(['/service']);
  }
  return hasServicePoint(storage)
    ? true
    : router.createUrlTree(['/servicePoint']);
};

/**
 * Keeps radiographer-only users out of every other section: put on each root
 * route they must not open. They are sent back to the beneficiary list.
 */
export const blockRadiographerGuard: CanActivateFn = () => {
  const storage = inject(SessionStorageService);
  return isRadiographerOnly(storage)
    ? inject(Router).createUrlTree([RADIOGRAPHER_HOME])
    : true;
};
