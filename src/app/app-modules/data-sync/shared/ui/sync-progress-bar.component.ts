import { NgIf } from '@angular/common';
import { Component, Input } from '@angular/core';

/** The progress bar the Data Sync screen already uses for the master download, with done of total. */
@Component({
  standalone: true,
  selector: 'app-sync-progress-bar',
  template: `
    <div class="h-4 w-full overflow-hidden rounded-full bg-muted">
      <div
        class="flex h-full items-center justify-center bg-primary text-[0.625rem] font-medium text-primary-foreground transition-all"
        role="progressbar"
        [style.width.%]="percent"
        [attr.aria-valuenow]="percent"
        aria-valuemin="0"
        aria-valuemax="100">
        <span *ngIf="percent >= 15">{{ percent }}%</span>
      </div>
    </div>
  `,
  imports: [NgIf],
})
export class SyncProgressBarComponent {
  @Input() done = 0;
  @Input() total = 0;

  get percent(): number {
    if (!this.total || this.total <= 0) {
      return 0;
    }
    return Math.max(
      0,
      Math.min(100, Math.floor((this.done * 100) / this.total))
    );
  }
}
