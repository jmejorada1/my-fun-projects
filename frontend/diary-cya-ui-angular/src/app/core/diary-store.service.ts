import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, forkJoin, map, tap } from 'rxjs';
import { PostResponse, PostService } from '../api/post.service';
import { ResourceService } from '../api/resource.service';
import { EntryData, parseData } from '../diary/diary-schema';
import { Context, DiaryEntry, Person } from '../diary/timeline';
import { AuthService } from './auth.service';

/** The logged-in user's diary: people, contexts and entries, loaded together. */
@Injectable({ providedIn: 'root' })
export class DiaryStore {
  private readonly resources = inject(ResourceService);
  private readonly posts = inject(PostService);
  private readonly auth = inject(AuthService);

  private readonly peopleSignal = signal<Person[]>([]);
  private readonly contextsSignal = signal<Context[]>([]);
  private readonly entriesSignal = signal<DiaryEntry[]>([]);
  private readonly unreadableSignal = signal(0);

  readonly people = this.peopleSignal.asReadonly();
  readonly contexts = this.contextsSignal.asReadonly();
  readonly entries = this.entriesSignal.asReadonly();
  /** Entries this version can't read, e.g. saved by a newer schemaVersion. */
  readonly unreadableCount = this.unreadableSignal.asReadonly();
  readonly peopleById = computed(() => new Map(this.people().map((p) => [p.id, p])));

  load(): Observable<void> {
    return forkJoin({
      people: this.resources.listAll(),
      contexts: this.resources.listContexts(),
      posts: this.posts.listAllByUser(this.userId()),
    }).pipe(
      map(({ people, contexts, posts }) => {
        this.peopleSignal.set(people);
        this.contextsSignal.set(contexts);
        this.setEntries(posts);
      }),
    );
  }

  addPerson(displayName: string, contextId: number): Observable<Person> {
    return this.resources
      .create(displayName, contextId)
      .pipe(tap((person) => this.peopleSignal.update((people) => [...people, person])));
  }

  addEntry(personId: number, bodyText: string, data: EntryData): Observable<DiaryEntry> {
    return this.posts.createTopLevel(personId, this.userId(), bodyText, data).pipe(
      map((post) => ({ ...toEntryFields(post), data })),
      tap((entry) => this.entriesSignal.update((entries) => [...entries, entry])),
    );
  }

  deleteEntry(id: number): Observable<void> {
    return this.posts
      .delete(id)
      .pipe(tap(() => this.entriesSignal.update((entries) => entries.filter((e) => e.id !== id))));
  }

  private setEntries(posts: PostResponse[]): void {
    const entries: DiaryEntry[] = [];
    let unreadable = 0;
    for (const post of posts.filter((p) => p.parentPostId === null)) {
      const parsed = parseData(post.data);
      if (parsed.status === 'entry') {
        entries.push({ ...toEntryFields(post), data: parsed.entry });
      } else if (parsed.status === 'unreadable') {
        unreadable++;
      }
    }
    this.entriesSignal.set(entries);
    this.unreadableSignal.set(unreadable);
  }

  private userId(): number {
    const user = this.auth.currentUser();
    if (!user) {
      throw new Error('No user is logged in.');
    }
    return user.id;
  }
}

function toEntryFields(post: PostResponse): Omit<DiaryEntry, 'data'> {
  return {
    id: post.id,
    personId: post.resourceId,
    bodyText: post.bodyText,
    createdAt: post.createdAt,
  };
}
