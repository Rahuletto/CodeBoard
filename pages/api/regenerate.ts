import { NextRequest, NextResponse } from 'next/server';
import { getStore } from '../../utils/store';

export const config = { runtime: 'edge' };

export default async function PATCH(req: NextRequest) {
  const res = NextResponse.next();
  try {
    if (req.method != 'PATCH')
      return new Response(JSON.stringify({ message: 'Invaid Method ! EXPECTED: PATCH method.', status: 405 }), { status: 405, headers: { 'content-type': 'application/json' } });

    const authorization = req.headers.get('authorization');
    const apikey = authorization;
    const store = await getStore();
    const token = await store.getUserByApiKey(apikey);

    if (!token)
      return new Response(JSON.stringify({ message: 'Not Authorized !', status: 401 }), { status: 401, headers: { 'content-type': 'application/json' } });

    function generateUUID() {
      var d = new Date().getTime();
      var uuid = 'codeboard_api.xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
        var r = (d + Math.random() * 16) % 16 | 0;
        d = Math.floor(d / 16);
        return (c == 'x' ? r : (r & 0x3 | 0x8)).toString(16);
      });
      return uuid;
    }
    const key = generateUUID();
    await store.upsertUser({ ...token, apiKey: key });

    return new Response(JSON.stringify({ regen: true, apiKey: key, status: 200 }), { status: 200, headers: { 'content-type': 'application/json' } });
  } catch (err) {
    console.error(err);
    return new Response(JSON.stringify({ message: 'Bad Request !', status: 400 }), { status: 400, headers: { 'content-type': 'application/json' } });
  }
}
