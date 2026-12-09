import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { CATEGORIES, SETTINGS, SOURCES } from '../../diary/diary-schema';
import { DiaryEntry, Person, daysLate, needsDetails } from '../../diary/timeline';

@Component({
  selector: 'app-entry-card',
  imports: [DatePipe],
  templateUrl: './entry-card.component.html',
  styleUrl: './entry-card.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EntryCardComponent {
  readonly entry = input.required<DiaryEntry>();
  readonly people = input.required<ReadonlyMap<number, Person>>();
  readonly deleting = input(false);
  readonly delete = output<DiaryEntry>();

  readonly categoryLabels = CATEGORIES;

  readonly view = computed(() => {
    const entry = this.entry();
    const data = entry.data;
    const name = (id: number) => this.people().get(id)?.displayName ?? `Unknown person #${id}`;
    return {
      person: this.people().get(entry.personId),
      personName: name(entry.personId),
      setting: data.setting ? SETTINGS[data.setting] : null,
      daysLate: daysLate(entry),
      needsDetails: needsDetails(entry),
      source: data.source ? SOURCES[data.source] : null,
      toldBy: data.toldById ? name(data.toldById) : null,
      involved: data.involvedIds.map(name),
      witnesses: data.witnessIds.map(name),
      feedback: data.actionableFeedback === undefined ? null : data.actionableFeedback ? 'Yes' : 'No',
    };
  });
  readonly hasMore = computed(() => {
    const v = this.view();
    const d = this.entry().data;
    return !!(v.source || v.involved.length || v.witnesses.length || d.quotes.length || v.feedback || d.impact || d.feelings);
  });
}
