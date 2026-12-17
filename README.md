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

## Supabase setup for cross-device profiles and media

The app stays browser-only when `supabase-config.js` is left blank. To sync accounts, profile settings, avatars, backgrounds, audio, cursors, and link emblems across devices:

1. Create a Supabase project and set its project URL and public anon/publishable key in `supabase-config.js`. The browser key is public; never put a service-role key there.
2. Run [`supabase-schema.sql`](./supabase-schema.sql) in the Supabase SQL Editor. It creates the profile table, signup trigger, RLS policies, and the `halo-media` bucket.
3. Enable email/password authentication. Set the Supabase Site URL to `https://yyuzuriah.github.io/bookish-eureka/` and allow `https://yyuzuriah.github.io/bookish-eureka/**` and `http://localhost:8000/**` as redirect URLs.
4. Sign up or log in with Supabase on each device. Public profiles can then be opened by their `?username=...` link; new uploads and profile edits sync to the cloud.

GitHub Pages publishes the `main` branch at `https://yyuzuriah.github.io/bookish-eureka/`. Commit and push the Supabase configuration and any site changes there for them to reach the published site. Without Supabase configured, signups are stored only in that browser and website origin; `localhost` and the published site have separate accounts. Configure both to use the same Supabase project to share accounts and profiles.

Uploads are limited to 50 MB each. The media bucket is public-read so published profile pages can load assets without requiring a visitor login; **anyone with a media URL can access that file, even if its profile is private**. Only authenticated users can upload into or modify their own folder. Do not upload sensitive/private files. Existing local profiles and media remain in that browser; creating a Supabase account with the same email migrates locally stored profile media when signed in on the original device.
