# Open Mic. Floor's Yours.

An event website built with React and Vite. Registrations are stored in Supabase. Artists and bands appear in a public lineup that updates live; audience registrations and contact names remain private.

## Run locally

1. Copy `.env.example` to `.env.local`.
2. Follow the Supabase setup below and fill in the project URL and publishable key.
3. Run `npm install`, then `npm run dev`.

Without Supabase settings, registration stays disabled and the live lineup is unavailable.

## Set up RSVP storage

1. Create a Supabase project at [supabase.com](https://supabase.com/).
2. In the project's SQL Editor, run the contents of [`supabase/schema.sql`](./supabase/schema.sql). If you already set up RSVP storage, run this script again to migrate the existing tables and permissions.
3. In Project Settings → API Keys, copy the **Project URL** and a **publishable key** (or the legacy `anon` key).
4. Put them in `.env.local`:

   ```dotenv
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   ```

The publishable/anon key is intended for browser use. **Never use or publish the `service_role` or secret key.** Row-level security lets visitors submit registrations and read only the public `lineup` table; private `rsvps` records cannot be listed or changed from the site. Artist names (or their registration name if no artist name is supplied), instruments, band names, band members, and lineup photos are public. Audience registrations and contact names stay private. To review all registrations, sign in to Supabase and open Table Editor → `rsvps`.

The schema script adds a public lineup revision signal to Supabase Realtime so new registrations and organizer edits appear without refreshing. It also creates a public photo bucket. Only signed-in Supabase users can edit the lineup or upload photos.

### Set up shared organizer access

1. In Supabase, create one email/password user under Authentication → Users. Share this single login with the people organizing the event; no individual editor accounts or SQL allowlist entries are needed.
2. Disable Supabase Auth signups in Authentication settings (this does not disable event RSVPs). This prevents other people from creating accounts that can edit the lineup. Any signed-in Supabase user can edit, so remove unrelated Auth users from this project.
3. Open `https://your-site/organize` (or `http://localhost:5173/organize` while developing) and sign in with the shared login.

Signed-in organizers can edit artist and band names, solo instruments, band members, photos, and whether an act is shown on the public lineup. Hidden entries can be restored. JPG, PNG, and WebP photos up to 5 MB are accepted; uploaded photos are public.

## Deploy with Cloudflare Pages

1. Push this repository to GitHub and import it into Cloudflare Pages.
2. Choose **Vite** (or configure the build command as `npm run build` and the output directory as `dist`).
3. In the Pages project's Settings → Environment variables, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for Production (and Preview if desired).
4. Deploy. Changes pushed to the connected branch will build and publish automatically.

Vite embeds `VITE_` variables in the public site at build time. Only the publishable/anon key belongs there. Supabase free-tier limits apply.
