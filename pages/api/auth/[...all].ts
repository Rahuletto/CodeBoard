import { NextRequest } from 'next/server';
import { getAuth } from '../../../utils/auth';

export const config = { runtime: 'edge' };

export default async function handler(req: NextRequest) {
  const auth = getAuth();
  return auth.handler(req);
}
