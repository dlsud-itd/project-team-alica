import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';

export interface BoothCheckpointItem {
  id: string;
  name: string;
  location: string | null;
  type: string;
  allowMultipleScans: boolean;
  requireMainEntry: boolean;
  parentId?: string | null;
}

export interface BoothGroup {
  booth: BoothCheckpointItem;
  children: BoothCheckpointItem[];
}

export function groupBoothCheckpoints(checkpoints: readonly BoothCheckpointItem[]): BoothGroup[] {
  const booths = checkpoints.filter((c) => c.type === 'BOOTH');
  const ids = new Set(booths.map((b) => b.id));
  const byName = (a: BoothCheckpointItem, b: BoothCheckpointItem) => a.name.localeCompare(b.name);
  const roots = booths.filter((b) => !b.parentId || !ids.has(b.parentId)).sort(byName);
  return roots.map((booth) => ({
    booth,
    children: booths.filter((b) => b.parentId === booth.id).sort(byName),
  }));
}

@Component({
  selector: 'app-event-booths-section',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './event-booths-section.component.html',
  styleUrl: './event-booths-section.component.scss',
})
export class EventBoothsSectionComponent {
  readonly checkpoints = input<readonly BoothCheckpointItem[]>([]);
  readonly showEmpty = input(false);
  readonly manageLink = input<string | readonly unknown[] | null>(null);

  readonly boothGroups = computed(() => groupBoothCheckpoints(this.checkpoints()));
}
