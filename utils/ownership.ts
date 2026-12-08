// Client-safe ownership helpers. This module has no server-only imports so
// the exact same code can be used from getServerSideProps and from browser
// components.
//
// Trust rule: ownership is decided ONLY from subjects attested by Supabase
// Auth via getUser() on the server — the immutable auth UUID (user.id) plus
// provider ids present in user.identities (for legacy board rows). The
// user-editable user_metadata.provider_id is NEVER an ownership subject.
// Browser components receive the verified subject list as SSR props; they do
// not derive it from the browser Session.
export type OwnershipIdentity = {
  pid?: string;
  userId?: string;
  providerIds?: readonly string[] | null;
};

export type OwnershipBoard = {
  author?: unknown;
  madeBy?: unknown;
} | null | undefined;

/** Every subject this verified caller legitimately owns (one canonical list). */
export function identitySubjects(identity: OwnershipIdentity): string[] {
  const subjects = [identity.pid, identity.userId, ...(identity.providerIds || [])];
  return [...new Set(subjects.filter((s): s is string => typeof s === 'string' && s.length > 0))];
}

/**
 * Ownership decision from an already-verified subject set (SSR props / client).
 */
export function subjectsOwnBoard(
  subjects: readonly string[] | null | undefined,
  board: OwnershipBoard,
): boolean {
  if (!board || !subjects?.length) return false;
  const verified = new Set(subjects);
  return (
    (typeof board.author === 'string' && verified.has(board.author)) ||
    (typeof board.madeBy === 'string' && verified.has(board.madeBy))
  );
}

/** Ownership decision from a verified identity. */
export function identityOwnsBoard(
  board: OwnershipBoard,
  identity: OwnershipIdentity,
): boolean {
  return subjectsOwnBoard(identitySubjects(identity), board);
}

/**
 * Subject used for outbound attribution fields. The immutable auth UUID comes
 * first; the server ignores these fields anyway but they must be truthful.
 */
export function primarySubject(subjects: readonly string[] | null | undefined): string | null {
  return subjects?.[0] ?? null;
}
