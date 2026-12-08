// Focused regression tests for board ownership: decided from ONE verified
// better-auth user id, never from user-editable profile fields.
import { describe, expect, it } from 'bun:test';
import {
  identityFromVerifiedUser,
  identityOwnsBoard as serverOwnsBoard,
} from '../utils/auth-server';
import {
  identityOwnsBoard,
  identitySubjects,
  primarySubject,
  subjectsOwnBoard,
} from '../utils/ownership';

const uuid = '11111111-2222-3333-4444-555555555555';

describe('shared verified subject set', () => {
  it('contains the immutable user id, deduplicated', () => {
    expect(identitySubjects({ pid: uuid, userId: uuid })).toEqual([uuid]);
    expect(primarySubject(identitySubjects({ pid: uuid, userId: uuid }))).toBe(uuid);
    expect(primarySubject([])).toBeNull();
  });

  it('never includes user-editable profile fields', () => {
    const attacker = {
      id: uuid,
      name: 'attacker',
      email: 'attacker@example.test',
    } as any;
    const identity = identityFromVerifiedUser(attacker);
    expect(identity.pid).toBe(uuid);
    expect(identitySubjects(identity)).toEqual([uuid]);
  });

  it('server and browser helpers agree on owner vs other-board decisions', () => {
    const owner = { pid: uuid, userId: uuid };
    const other = { pid: 'other-uuid', userId: 'other-uuid' };

    const ownedBoard = { key: 'owned', author: uuid, madeBy: uuid };
    expect(subjectsOwnBoard(identitySubjects(owner), ownedBoard)).toBe(true);
    expect(identityOwnsBoard(ownedBoard, owner)).toBe(true);
    expect(serverOwnsBoard(ownedBoard, owner)).toBe(true);

    const victimBoard = { key: 'victim', author: 'victim-uuid', madeBy: 'victim-uuid' };
    expect(subjectsOwnBoard(identitySubjects(other), victimBoard)).toBe(false);
    expect(identityOwnsBoard(victimBoard, other)).toBe(false);
    expect(serverOwnsBoard(victimBoard, other)).toBe(false);

    expect(subjectsOwnBoard([], ownedBoard)).toBe(false);
    expect(subjectsOwnBoard(identitySubjects(owner), { author: 'someone-else' })).toBe(false);
    expect(serverOwnsBoard(null, owner)).toBe(false);
  });
});

describe('UI ownership consumers', () => {
  it('no page uses user_metadata.provider_id for ownership or payloads', async () => {
    const paths = [
      '../pages/index.tsx',
      '../pages/fork/[id].tsx',
      '../pages/edit/[id].tsx',
      '../pages/bin/[id].tsx',
    ];
    for (const path of paths) {
      const source = await Bun.file(new URL(path, import.meta.url)).text();
      expect(source).not.toContain('user_metadata?.provider_id');
      expect(source).not.toContain('user_metadata.provider_id');
      expect(source).toContain('subjects');
    }
  });

  it('edit and bin decide ownership from the verified subject set', async () => {
    const edit = await Bun.file(new URL('../pages/edit/[id].tsx', import.meta.url)).text();
    const bin = await Bun.file(new URL('../pages/bin/[id].tsx', import.meta.url)).text();
    expect(edit).toContain('subjectsOwnBoard(subjects, board)');
    expect(edit).toContain('identitySubjects(verifiedUser)');
    expect(bin).toContain('subjectsOwnBoard(subjects, board)');
    expect(bin).toContain('identitySubjects(verifiedUser)');
  });

  it('SSR profile lookups loop over verified subjects', async () => {
    for (const path of ['../pages/index.tsx', '../pages/fork/[id].tsx', '../pages/edit/[id].tsx']) {
      const source = await Bun.file(new URL(path, import.meta.url)).text();
      expect(source).toContain('for (const subject of subjects)');
      expect(source).toContain('store.getUserById(subject)');
    }
  });
});
