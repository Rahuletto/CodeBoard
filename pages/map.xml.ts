import { getStore } from '../utils/store';
import { canonicalOrigin } from '../utils/canonical-origin';

function generateSiteMap(origin: string, boards: string[]) {
  return `<?xml version="1.0" encoding="UTF-8"?>
   <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
     <url>
       <loc>${origin}/home</loc>
       <priority>1.00</priority>
     </url>
     <url>
     <loc>${origin}</loc>
       <priority>0.90</priority>
     </url>
     <url>
       <loc>${origin}/privacy</loc>
       <priority>0.85</priority>
     </url>
     <url>
       <loc>${origin}/docs</loc>
       <priority>0.80</priority>
     </url>
     <url>
       <loc>${origin}/docs/ping</loc>
       <priority>0.80</priority>
     </url>
     <url>
       <loc>${origin}/docs/teapot</loc>
       <priority>0.80</priority>
     </url>
     <url>
       <loc>${origin}/docs/save</loc>
       <priority>0.80</priority>
     </url>
     <url>
       <loc>${origin}/docs/fetch</loc>
       <priority>0.80</priority>
     </url>
     <url>
       <loc>${origin}/map.xml</loc>
       <priority>0.70</priority>
     </url>
     ${boards
       .map((key) => {
         return `
       <url>
           <loc>${`${origin}/bin/${key}`}</loc>
       </url>
     `;
       })
       .join('')}
   </urlset>
 `;
}

function SiteMap() {
  // getServerSideProps will do the heavy lifting
}

export async function getServerSideProps({ req, res }) {
  const host = (req.headers?.host as string) || '';
  const protocol = host.includes('localhost') || host.startsWith('127.') ? 'http' : 'https';
  const origin = canonicalOrigin(host ? `${protocol}://${host}` : undefined);

  // Board keys come straight from the Durable Object store (no HTTP
  // self-fetch to a hardcoded production origin any more).
  const store = await getStore();
  const keys = await store.listAllBoardKeys();

  const sitemap = generateSiteMap(origin, keys);

  res.setHeader('Content-Type', 'text/xml');
  // we send the XML to the browser
  res.write(sitemap);
  res.end();

  return {
    props: {},
  };
}

export default SiteMap;
export const config = { runtime: "experimental-edge" };
