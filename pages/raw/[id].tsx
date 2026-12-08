// NextJS Stuff
import { GetServerSidePropsContext } from 'next';
import router from 'next/router';
import { useEffect, useState } from 'react';
import { fetchBoardFromApi } from '../../utils/fetch-board';

export default function MyComponent({
  id,
  file,
}: {
  id: string;
  file: string;
}) {
  const [text, setText] = useState('');

  useEffect(() => {
    fetchBoardFromApi(id).then((b) => {
      if (!b) return router.push('/404');

      const f = b.files.find((a) => a.name == file)
      setText(f.value);
    });
  });
  return (
    <textarea
      disabled
      style={{
        resize: 'none',
        background: 'transparent',
        border: '0px none',
        height: '95vh',
        width: '100%',
      }}
      value={text}></textarea>
  );
}

// Edge Function
export const config = {
  runtime: 'experimental-edge' 
};

export async function getServerSideProps(context: GetServerSidePropsContext) {
  return { props: { id: context.params.id, file: context.query.file } };
}
