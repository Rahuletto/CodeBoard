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
import { createServerSupabaseClient } from '../../utils/supabase-server';
import { useSupabaseClient } from '../../utils/supabase-context';
import { IconType } from 'react-icons-ng';

// Lazy loading
const MetaTags = dynamic(() => import('../../components/Metatags'), {
  ssr: true,
});
const Header = dynamic(() => import('../../components/Header'), { ssr: true });

export default function SignIn() {
  const supabaseClient = useSupabaseClient();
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

        <div className={[generalStyles.lander, 'signin-lander'].join(' ')}>
          <div className="signin">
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
              <button
                onClick={() =>
                  supabaseClient.auth.signInWithOAuth({
                    provider: 'github',
                  })
                }>
                <FaGithub /> Authorize with Github
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}

export const getServerSideProps = async (ctx) => {
  // getUser() revalidates the token with Supabase Auth; getSession() would
  // trust an unverified cookie and is never used in server code.
  const supabase = createServerSupabaseClient(ctx);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user)
    return {
      redirect: {
        destination: '/account',
        permanent: false,
      },
    };

  return {
    props: {},
  };
};

export const config = { runtime: 'experimental-edge' };
