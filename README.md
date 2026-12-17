# Halo Bio-Link

A responsive multi-page bio-link application built with HTML, CSS, JavaScript, jQuery, and an optional Supabase client dependency.

## Routes

- `index.html` — Home, login/sign-up, demo entry, dashboard, and public profile view
- `explore.html` — Public profile directory and jQuery live search
- `demo.html` — Free live profile demo builder, gallery, slideshow, local saving, and sharing
- `about.html` — Setup instructions, comparison tables, FAQ accordion, and credits

## Run locally

```bash
npm install
npm start
```

Open `http://localhost:8000`.

## Supabase configuration

The static prototype stores accounts and profile settings in localStorage and uploaded background, audio, cursor, and link-emblem files in IndexedDB. Public profiles fill the viewport and support image/video backgrounds, an optional overlay panel, custom cursors, and visitor-controlled audio. Uploaded files are available only in the same browser; use hosted storage for shareable media when deploying a real public service.

For hosted accounts, set a project URL and public anon key in `supabase-config.js`. Create a `profiles` table with RLS policies that allow owners to update their own rows and permit public reads for profiles with `public = true`. Configure Storage buckets for avatars and backgrounds. Never expose a Supabase service-role key in browser code.
