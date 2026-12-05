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
import { NgClass } from '@angular/common';
import { Component, Input } from '@angular/core';

/** A thin bar showing how much of a total is done. */
@Component({
  standalone: true,
  selector: 'app-sync-progress-bar',
  imports: [NgClass],
  template: `
    <div
      class="h-2 w-full overflow-hidden rounded-full bg-muted"
      role="progressbar"
      aria-valuemin="0"
      [attr.aria-valuemax]="total"
      [attr.aria-valuenow]="done">
      <div
        class="h-full rounded-full transition-all duration-500"
        [ngClass]="{
          'bg-primary': tone === 'primary',
          'bg-success': tone === 'success',
          'bg-destructive': tone === 'destructive',
          'bg-warning': tone === 'warning',
        }"
        [style.width.%]="percent"></div>
    </div>
  `,
})
export class SyncProgressBarComponent {
  @Input() done = 0;
  @Input() total = 0;
  @Input() tone: 'primary' | 'success' | 'destructive' | 'warning' = 'primary';

  get percent(): number {
    if (!this.total || this.total <= 0) {
      return 0;
    }
    return Math.max(0, Math.min(100, (this.done * 100) / this.total));
  }
}
