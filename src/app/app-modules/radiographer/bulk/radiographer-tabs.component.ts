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

import { Component } from '@angular/core';
import { NgFor } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';

/**
 * "Single upload" / "Multiple upload" switch shown above the radiographer
 * worklist and the bulk upload page. Route links styled as shadcn tabs, so
 * each tab keeps its own URL (refresh and Back stay on it).
 */
@Component({
  selector: 'app-radiographer-tabs',
  standalone: true,
  imports: [NgFor, RouterLink, RouterLinkActive],
  template: `
    <nav
      aria-label="Upload mode"
      class="inline-flex w-fit items-center rounded-lg bg-muted p-[3px] text-muted-foreground">
      <a
        *ngFor="let tab of tabs"
        [routerLink]="tab.link"
        routerLinkActive="bg-background text-foreground! shadow-sm"
        ariaCurrentWhenActive="page"
        class="inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium text-muted-foreground no-underline transition-[color,box-shadow] hover:text-foreground"
        >{{ tab.label }}</a
      >
    </nav>
  `,
})
export class RadiographerTabsComponent {
  readonly tabs = [
    { label: 'Single upload', link: '/radiographer/worklist' },
    { label: 'Multiple upload', link: '/radiographer/bulk-upload' },
  ];
}
