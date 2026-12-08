// Small shared response helpers for API routes. Keeping the JSON shapes intact
// matters: the UI and existing API consumers read `status` from the body.
export function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

export function unauthorizedResponse(): Response {
  return jsonResponse({ message: 'Not Authorized !', from: 'MIDDLEWARE', status: 401 }, 401);
}

export function forbiddenResponse(): Response {
  return jsonResponse({ message: 'Not Authorized ! You do not own this board', status: 403 }, 403);
}

export function notFoundResponse(): Response {
  return jsonResponse({ message: 'NOT FOUND. Try a valid board id', status: 404 }, 404);
}

export function badRequestResponse(message: string): Response {
  return jsonResponse({ message, status: 400 }, 400);
}
