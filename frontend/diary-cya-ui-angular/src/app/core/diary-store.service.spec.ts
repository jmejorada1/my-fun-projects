import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { PostResponse, PostService } from '../api/post.service';
import { ResourceService } from '../api/resource.service';
import { ALEX, ME, SAM, WORK, entryData } from '../testing/fixtures';
import { AuthService } from './auth.service';
import { DiaryStore } from './diary-store.service';

function post(id: number, data: unknown, parentPostId: number | null = null): PostResponse {
  return { id, resourceId: ALEX.id, parentPostId, bodyText: `post ${id}`, data, createdAt: '2026-11-21T00:00:00Z' };
}

describe('DiaryStore', () => {
  let store: DiaryStore;
  let resources: { listAll: ReturnType<typeof vi.fn>; listContexts: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn> };
  let posts: { listAllByUser: ReturnType<typeof vi.fn>; createTopLevel: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    localStorage.clear();
    resources = {
      listAll: vi.fn(() => of([ALEX])),
      listContexts: vi.fn(() => of([WORK])),
      create: vi.fn(() => of(SAM)),
    };
    posts = {
      listAllByUser: vi.fn(() => of([])),
      createTopLevel: vi.fn(() => of(post(50, null))),
      delete: vi.fn(() => of(undefined)),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ResourceService, useValue: resources },
        { provide: PostService, useValue: posts },
      ],
    });
    TestBed.inject(AuthService).setCurrentUser(ME);
    store = TestBed.inject(DiaryStore);
  });

  afterEach(() => localStorage.clear());

  it('loads people, contexts and the logged-in user’s entries', () => {
    posts.listAllByUser.mockReturnValue(of([post(1, entryData())]));

    store.load().subscribe();

    expect(posts.listAllByUser).toHaveBeenCalledWith(ME.id);
    expect(store.people()).toEqual([ALEX]);
    expect(store.contexts()).toEqual([WORK]);
    expect(store.peopleById().get(ALEX.id)).toBe(ALEX);
    expect(store.entries()).toEqual([
      { id: 1, personId: ALEX.id, bodyText: 'post 1', createdAt: '2026-11-21T00:00:00Z', data: entryData() },
    ]);
  });

  it('skips replies and other kinds, and counts entries it cannot read', () => {
    posts.listAllByUser.mockReturnValue(
      of([
        post(1, entryData()),
        post(2, entryData(), 1),
        post(3, { schemaVersion: 1, kind: 'response' }),
        post(4, { schemaVersion: 2, kind: 'entry', occurredAt: '2026-11-20T00:00:00Z' }),
        post(5, null),
      ]),
    );

    store.load().subscribe();

    expect(store.entries().map((e) => e.id)).toEqual([1]);
    expect(store.unreadableCount()).toBe(2);
  });

  it('adds a person to the list', () => {
    let added: unknown;
    store.load().subscribe();

    store.addPerson('Sam Ortiz', WORK.id).subscribe((p) => (added = p));

    expect(resources.create).toHaveBeenCalledWith('Sam Ortiz', WORK.id);
    expect(added).toBe(SAM);
    expect(store.people()).toEqual([ALEX, SAM]);
  });

  it('adds an entry for the logged-in user', () => {
    const data = entryData({ severity: 2 });

    store.addEntry(ALEX.id, 'What happened', data).subscribe();

    expect(posts.createTopLevel).toHaveBeenCalledWith(ALEX.id, ME.id, 'What happened', data);
    expect(store.entries()).toEqual([
      { id: 50, personId: ALEX.id, bodyText: 'post 50', createdAt: '2026-11-21T00:00:00Z', data },
    ]);
  });

  it('removes a deleted entry', () => {
    posts.listAllByUser.mockReturnValue(of([post(1, entryData()), post(2, entryData())]));
    store.load().subscribe();

    store.deleteEntry(1).subscribe();

    expect(posts.delete).toHaveBeenCalledWith(1);
    expect(store.entries().map((e) => e.id)).toEqual([2]);
  });

  it('refuses to load without a logged-in user', () => {
    TestBed.inject(AuthService).logout();

    expect(() => store.load()).toThrow('No user is logged in.');
  });
});
