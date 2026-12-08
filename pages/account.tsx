// NextJS stuff
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import React, { useLayoutEffect, useState } from 'react';

// Auth and Database
import {
  createServerSupabaseClient,
  identityFromVerifiedUser,
  identitySubjects,
} from '../utils/supabase-server';
import { useSession, useSupabaseClient } from '../utils/supabase-context';

// Styles
import styles from '../styles/Account.module.css';

// Icons
const FaGithub = dynamic<React.ComponentProps<IconType>>(
  () => import('react-icons-ng/fa').then((mod) => mod.FaGithub),
  { ssr: false },
);
const FaUser = dynamic<React.ComponentProps<IconType>>(
  () => import('react-icons-ng/fa').then((mod) => mod.FaUser),
  { ssr: false },
);

const LuRefreshCw = dynamic<React.ComponentProps<IconType>>(
  () => import('react-icons-ng/lu').then((mod) => mod.LuRefreshCw),
  { ssr: false },
);
const Md2RobotExcited = dynamic<React.ComponentProps<IconType>>(
  () => import('react-icons-ng/md2').then((mod) => mod.Md2RobotExcited),
  { ssr: false },
);

// Our imports
import Link from 'next/link';
import { IconType } from 'react-icons-ng';
import { HiCheckBadge } from 'react-icons-ng/hi';

// Lazy loading
const MetaTags = dynamic(() => import('../components/Metatags'), { ssr: true });
const Header = dynamic(() => import('../components/Header'), { ssr: true });

export default function Account({ github, bds, apiBds, id, api, verified }) {
  const router = useRouter();

  const supabase = useSupabaseClient();
  const session = useSession();

  const [apiKey, setApiKey] = useState(api);
  const [ratelimit, setRatelimit] = useState(false);

  const [boards, setBoards] = useState(bds);
  const [mode, setMode] = useState('user');
  const [isUser, setIsUser] = useState(true);

  // DARK MODE & LIGHT MODE
  const [theme, setTheme] = useState<'light' | 'dark' | string>();

  useLayoutEffect(() => {
    setTheme(localStorage.getItem('theme') || 'dark');
  }, []);

  function switchMode() {
    if (mode == 'user') {
      setMode('api');
      setBoards(apiBds);
      setIsUser(false);
    } else if (mode == 'api') {
      setMode('user');
      setBoards(bds);
      setIsUser(true);
    }
  }

  async function deleteBoard(b) {
    const res = await fetch(`/api/boards/delete?key=${b}`, { method: 'DELETE' });
    if (res.ok) router.reload();
  }

  async function regenerate() {
    try {
      const response = await fetch(`/api/regenerate`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: api,
        },
      });
      const result = (await response.json()) as { regen?: boolean; apiKey?: string };

      if (result.regen) {
        setApiKey(result.apiKey);
        setRatelimit(true);

        const btn = document.getElementById('regen');

        (btn as HTMLButtonElement).style.background = 'var(--red)';
        (btn as HTMLButtonElement).style.opacity = '0.4';
        (btn as HTMLButtonElement).disabled = true;
      } else throw new Error('RATELIMIT');
    } catch {
      setRatelimit(true);
      const btn = document.getElementById('regen');

      (btn as HTMLButtonElement).style.background = 'var(--red)';
      (btn as HTMLButtonElement).style.opacity = '0.4';
      (btn as HTMLButtonElement).disabled = true;
    }
  }

  return (
    <div className={styles.container}>
      <MetaTags />

      <main className={styles.main}>
        <Header theme={theme} setTheme={setTheme} />

        <div className={styles.lander}>
          <div className={styles.account}>
            <div className={styles.wrapper}>
              <img
                alt="profile picture"
                src={session?.user?.user_metadata?.avatar_url}
                className={styles.profile}
              />

              <div className={styles.details}>
                <h1>
                  {session?.user?.user_metadata?.name}
                  {verified ? (
                    <HiCheckBadge
                      title="Verified"
                      style={{ marginLeft: '8px', color: 'var(--purple-dark)' }}
                    />
                  ) : null}
                </h1>
                {github ? (
                  <Link href={github} className={styles.githubURL}>
                    <FaGithub style={{ marginRight: '6px' }} />
                    {session?.user?.user_metadata?.user_name}{' '}
                  </Link>
                ) : null}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <p>API Key: </p>{' '}
              <code className={styles.secret}>
                <span>{apiKey}</span>
              </code>
              <button
                title={ratelimit ? 'Ratelimited !' : 'Regenerate API Key'}
                onClick={() => (ratelimit ? null : regenerate())}
                id="regen"
                className={styles.regen}>
                <LuRefreshCw
                  title={ratelimit ? 'Ratelimited !' : 'Regenerate API Key'}
                />
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <p>User ID: </p>{' '}
              <code className={styles.secret}>
                <span>{id}</span>
              </code>
            </div>

            <button
              title="Sign out"
              onClick={() => {
                router.push('/');
                supabase.auth.signOut();
              }}
              className={styles.signOut}>
              Sign Out
            </button>
          </div>
          <div
            className={styles.repo}
            style={!isUser ? { borderColor: 'var(--purple)' } : null}>
            <div
              style={{
                display: 'flex',
                gap: '12px',
                justifyContent: 'space-between',
              }}>
              <h1>{isUser ? 'Your Boards' : 'API Boards'}</h1>

              <div
                style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <span style={{ fontSize: '26px', color: 'var(--purple)' }}>
                  <Md2RobotExcited
                    title="Boards made using your api"
                    style={{ fontSize: '26px', color: 'var(--purple)' }}
                  />
                </span>
                <label className="switch">
                  <input
                    onContextMenu={() => {}}
                    checked={isUser}
                    onChange={(_event) => {
                      switchMode();
                    }}
                    type="checkbox"
                  />
                  <span className="boardSlider round"></span>
                </label>
                <span style={{ fontSize: '26px', color: 'var(--green)' }}>
                  <FaUser
                    title="Boards made by you"
                    style={{ fontSize: '24px', color: 'var(--green)' }}
                  />
                </span>
              </div>
            </div>

            {boards &&
              boards.map((b) => (
                <div className={styles.boardList} key={b.key}>
                  <h3>{b.name}</h3>
                  <p>{b.description}</p>
                  <div className={styles.buttons}>
                    <Link title={`/bin/${b.key}`} href={`/bin/${b.key}`}>
                      /bin/{b.key}
                    </Link>
                    {isUser ? (
                      <button
                        style={{ background: 'var(--orange)' }}
                        title="Edit the board"
                        onClick={() => router.push(`/edit/${b.key}`)}>
                        Edit
                      </button>
                    ) : null}
                    {isUser ? (
                      <button
                        title="Delete the board"
                        onClick={() => deleteBoard(b.key)}>
                        Delete
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
            {!boards || !boards[0] ? <p>No boards found</p> : null}
          </div>
        </div>
      </main>
    </div>
  );
}

export const getServerSideProps = async (ctx) => {
  // Verified identity only: getUser() calls Supabase Auth, unlike the
  // unverified cookie decode performed by getSession().
  const supabase = createServerSupabaseClient(ctx);
  const {
    data: { user: authUser },
  } = await supabase.auth.getUser();

  if (!authUser)
    return { redirect: { destination: '/auth/signin', permanent: false } };

  const metadata = (authUser.user_metadata ?? {}) as Record<string, unknown>;
  // Immutable auth identity: user_metadata.provider_id is user-editable.
  // Attested provider ids from user.identities only cover legacy board rows.
  const identity = identityFromVerifiedUser(authUser);
  const subjects = identitySubjects(identity);
  const { getStore } = await import('../utils/store');
  const store = await getStore();
  let user = null;
  for (const subject of subjects) {
    const found = await store.getUserById(subject);
    if (found) {
      user = found;
      break;
    }
  }
  if (!user)
    return { redirect: { destination: '/auth/signin', permanent: false } };

  const boards: any[] = [];
  const apiBds: any[] = [];
  const seenBoards = new Set<string>();
  const seenApi = new Set<string>();
  for (const subject of subjects) {
    for (const board of await store.listBoardsByAuthor(subject, 100)) {
      if (!seenBoards.has(String(board.key))) {
        seenBoards.add(String(board.key));
        boards.push(board);
      }
    }
    for (const board of await store.listBoardsByMadeBy(subject, 100)) {
      if (!seenApi.has(String(board.key))) {
        seenApi.add(String(board.key));
        apiBds.push(board);
      }
    }
  }

  return {
    props: {
      bds: boards ?? [],
      apiBds: apiBds ?? [],
      id: user.id ?? '',
      api: user.apiKey ?? '',
      verified: user.verified ?? false,
      github: metadata.user_name
        ? 'https://github.com/' + String(metadata.user_name)
        : '',
    },
  };
};

export const config = { runtime: 'experimental-edge' };
