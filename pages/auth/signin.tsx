import dynamic from 'next/dynamic';
import { useLayoutEffect, useState } from 'react';

// Styles
import generalStyles from '../../styles/General.module.css';

// Icons
const FaGithub = dynamic<React.ComponentProps<IconType>>(
  () => import('react-icons-ng/fa').then((mod) => mod.FaGithub),
  { ssr: false },
);

// Auth
import { getVerifiedUserFromHeaders } from '../../utils/auth-server';
import { authClient } from '../../utils/auth-client';
import { IconType } from 'react-icons-ng';

// Lazy loading
const MetaTags = dynamic(() => import('../../components/Metatags'), {
  ssr: true,
});
const Header = dynamic(() => import('../../components/Header'), { ssr: true });

export default function SignIn(props: { githubEnabled?: boolean }) {
  const [error, setError] = useState<string | null>(null);
  // DARK MODE & LIGHT MODE
  const [theme, setTheme] = useState<'light' | 'dark' | string>('dark');

  useLayoutEffect(() => {
    setTheme(localStorage.getItem('theme') || 'dark');
  }, []);

  return (
    <div className={generalStyles.container}>
      <MetaTags
        title="Sign in"
        description="Login with your Github account and get more perks."
      />

      <main className={generalStyles.main}>
        <Header theme={theme} setTheme={setTheme} />

        <div
          className={[generalStyles.lander, 'signin-lander'].join(' ')}
          style={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
          <div
            className="signin"
            style={{
              width: '100%',
              maxWidth: '420px',
              height: 'auto',
              margin: '0 auto',
              padding: '24px',
              boxSizing: 'border-box',
            }}>
            <div className="details">
              <FaGithub style={{ fontSize: '64px' }} />
              <h1 style={{ margin: '6px' }}>Sign in</h1>
              <p>
                We want you to authorize with GitHub. Don&quot;t worry, We are
                transparent of what we going to access.
              </p>
              <ul>
                <li>Your Name</li>
                <li>Your Profile picture</li>
                <li>
                  Your Email{' '}
                  <span style={{ color: 'var(--green)' }}>{'(Encrypted)'}</span>
                </li>
              </ul>
            </div>

            <div key="github">
              {props.githubEnabled === false ? (
                <p style={{ color: 'var(--red)' }}>
                  GitHub login is not configured: set GITHUB_CLIENT_ID and
                  GITHUB_CLIENT_SECRET.
                </p>
              ) : null}
              <button
                disabled={props.githubEnabled === false}
                onClick={async () => {
                  setError(null);
                  const result = await authClient.signIn.social({
                    provider: 'github',
                    callbackURL: '/',
                  });
                  if ((result as any)?.error) {
                    setError((result as any).error.message || 'GitHub sign-in failed');
                  }
                }}>
                <FaGithub /> Authorize with Github
              </button>
              {error ? <p style={{ color: 'var(--red)' }}>{error}</p> : null}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export const getServerSideProps = async (ctx: any) => {
  const headers = new Headers();
  const raw = ctx.req.headers || {};
  for (const [key, value] of Object.entries(raw)) {
    if (Array.isArray(value)) headers.set(key, value.join(', '));
    else if (typeof value === 'string') headers.set(key, value);
  }
  const verifiedUser = await getVerifiedUserFromHeaders(headers);

  if (verifiedUser)
    return {
      redirect: {
        destination: '/account',
        permanent: false,
      },
    };

  return {
    props: {
      githubEnabled: Boolean(
        process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET,
      ),
    },
  };
};

export const config = { runtime: 'experimental-edge' };
