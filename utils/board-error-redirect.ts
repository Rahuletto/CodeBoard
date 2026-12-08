// Shared redirect helper for failed board create/update calls.
// A 401 means the caller is not signed in (or the session expired), so send
// them to sign in; any other failure keeps the existing /500 behaviour.
export function redirectOnBoardError(
  status: number,
  router: { push: (url: string) => void },
): void {
  if (status === 401) router.push('/auth/signin');
  else router.push('/500');
}
