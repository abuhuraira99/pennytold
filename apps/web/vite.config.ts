import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * Nothing may leave the page: no server is allowed as a target for requests. `blob:` is for files
 * the visitor downloads. Styles set from script (positions of moving things) need 'unsafe-inline'.
 */
const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "worker-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'none'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');
const policy = (): Plugin => ({
  name: 'policy',
  apply: 'build',
  transformIndexHtml: (html) =>
    html.replace(
      '<head>',
      `<head>\n    <meta http-equiv="Content-Security-Policy" content="${POLICY}" />`,
    ),
});

/** Link previews need whole addresses, so they are only put in when the address is known. */
const preview = (site = process.env.SITE): Plugin => ({
  name: 'preview',
  transformIndexHtml: () =>
    site
      ? [
          { tag: 'meta', attrs: { property: 'og:image', content: `${site}/share.jpg` } },
          { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
        ]
      : [],
});

const page = (p: string) => resolve(import.meta.dirname, p);
export default defineConfig({
  root: import.meta.dirname,
  plugins: [policy(), preview()],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  // The fee tables are read faster as text than as a program.
  json: { stringify: true },
  build: {
    target: 'es2023',
    // Preloading by script would need inline code, which the policy forbids.
    modulePreload: { polyfill: false },
    rolldownOptions: {
      input: {
        home: page('index.html'),
        january: page('january/index.html'),
        desk: page('desk/index.html'),
      },
    },
  },
  worker: { format: 'es' },
});
