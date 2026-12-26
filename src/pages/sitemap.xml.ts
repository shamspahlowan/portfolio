import type { APIRoute } from 'astro';

// Every page except the 404, so a new page is in the list by itself. robots.txt tells search engines about it.
const paths = Object.keys(import.meta.glob('./**/*.astro')).filter((f) => f !== './404.astro')
  .map((f) => f.slice(2).replace(/index\.astro$/, '').replace(/\.astro$/, '/'));

export const GET: APIRoute = ({ site }) => new Response(
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `  <url><loc>${new URL(p, site)}</loc></url>`).join('\n')}\n</urlset>\n`,
  { headers: { 'Content-Type': 'application/xml' } },
);
