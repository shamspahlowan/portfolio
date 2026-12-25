// @ts-check
import { defineConfig } from 'astro/config';
import localCounts from './dev/counts.mjs';
import speedNotes from './dev/perf.mjs';

export default defineConfig({
  site: 'https://shamspahlowan.me',
  trailingSlash: 'always',
  devToolbar: { enabled: false },
  integrations: [speedNotes, localCounts],
});
