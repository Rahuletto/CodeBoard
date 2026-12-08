// Focused regression tests for re-review round 2 F2: board ownership must be
// decided from ONE verified subject set (Supabase auth UUID + attested
// identities), never from the user-editable user_metadata.provider_id.
import { describe, expect, it } from 'bun:test';
import {
  identityFromVerifiedUser,
  identityOwnsBoard as serverOwnsBoard,
  identitySubjects as serverSubjects,
} from '../utils/supabase-server';
import {
  identityOwnsBoard,
  identitySubjects,
  primarySubject,
  subjectsOwnBoard,
} from '../utils/ownership';

const uuid = '11111111-2222-3333-4444-555555555555';
const legacyProviderId = 'legacy-github-id';
const attackerProviderId = 'attacker-github-id';
const victimProviderId = 'victim-github-id';

describe('shared verified subject set (F2)', () => {
  it('contains the immutable UUID and attested provider ids, deduplicated', () => {
    expect(identitySubjects({
      pid: uuid,
      userId: uuid,
      providerIds: [legacyProviderId, uuid, '', legacyProviderId],
    })).toEqual([uuid, legacyProviderId]);
    expect(primarySubject(identitySubjects({ pid: uuid, userId: uuid, providerIds: [] }))).toBe(uuid);
    expect(primarySubject([])).toBeNull();
  });

  it('never includes a mutated user_metadata.provider_id', () => {
    // A user can edit their own metadata to claim the victim's provider id.
    // Only Supabase-attested identities are allowed into the subject set.
    const attacker = {
      id: uuid,
      user_metadata: { provider_id: victimProviderId },
      identities: [{ id: attackerProviderId, identityData: { provider_id: attackerProviderId } }],
    } as any;
    const identity = identityFromVerifiedUser(attacker);
    expect(identity.pid).toBe(uuid);
    expect(identitySubjects(identity)).toEqual([uuid, attackerProviderId]);
    expect(identitySubjects(identity)).not.toContain(victimProviderId);
  });

  it('server and browser helpers agree on owner vs other-board decisions', () => {
    const newOwner = { pid: uuid, userId: uuid, providerIds: [] };
    const legacyOwner = { pid: 'new-uuid', userId: 'new-uuid', providerIds: [legacyProviderId] };
    const attacker = { pid: uuid, userId: uuid, providerIds: [attackerProviderId] };

    // UUID-keyed board created by the current server path.
    const newBoard = { key: 'new', author: uuid, madeBy: uuid };
    expect(subjectsOwnBoard(identitySubjects(newOwner), newBoard)).toBe(true);
    expect(identityOwnsBoard(newBoard, newOwner)).toBe(true);
    expect(serverOwnsBoard(newBoard, newOwner)).toBe(true);

    // Legacy provider-id board remains editable by its real owner.
    const legacyBoard = { key: 'legacy', author: legacyProviderId, madeBy: legacyProviderId };
    expect(subjectsOwnBoard(identitySubjects(legacyOwner), legacyBoard)).toBe(true);
    expect(identityOwnsBoard(legacyBoard, legacyOwner)).toBe(true);
    expect(serverOwnsBoard(legacyBoard, legacyOwner)).toBe(true);

    // A forged metadata subject never grants access to the victim's board.
    const victimBoard = { key: 'victim', author: victimProviderId, madeBy: victimProviderId };
    expect(subjectsOwnBoard(identitySubjects(attacker), victimBoard)).toBe(false);
    expect(identityOwnsBoard(victimBoard, attacker)).toBe(false);
    expect(serverOwnsBoard(victimBoard, attacker)).toBe(false);
    expect(serverSubjects(attacker)).not.toContain(victimProviderId);

    // No viewer, empty subject set, or unrelated madeBy row is an owner.
    expect(subjectsOwnBoard([], newBoard)).toBe(false);
    expect(subjectsOwnBoard(identitySubjects(newOwner), { author: 'someone-else' })).toBe(false);
    expect(subjectsOwnBoard(identitySubjects(newOwner), { madeBy: victimProviderId })).toBe(false);
    expect(serverOwnsBoard(null, newOwner)).toBe(false);
  });
});

describe('UI ownership consumers (F2)', () => {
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
    expect(edit).toContain('identitySubjects(identityFromVerifiedUser(user))');
    expect(bin).toContain('subjectsOwnBoard(subjects, board)');
    expect(bin).toContain('identitySubjects(identityFromVerifiedUser(data.user))');
  });

  it('SSR profile lookups loop over verified subjects', async () => {
    for (const path of ['../pages/index.tsx', '../pages/fork/[id].tsx', '../pages/edit/[id].tsx']) {
      const source = await Bun.file(new URL(path, import.meta.url)).text();
      expect(source).toContain('for (const subject of subjects)');
      expect(source).toContain('store.getUserById(subject)');
    }
  });
});
