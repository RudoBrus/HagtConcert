# Open Mic. Floor's Yours.

An event website built with React and Vite. RSVP submissions are stored in Supabase; the public site can submit RSVP details but cannot read or change stored responses.

## Run locally

1. Copy `.env.example` to `.env.local`.
2. Follow the Supabase setup below and fill in the project URL and publishable key.
3. Run `npm install`, then `npm run dev`.

Without Supabase settings, the RSVP form stays disabled and explains that responses are not being saved.

## Set up RSVP storage

1. Create a Supabase project at [supabase.com](https://supabase.com/).
2. In the project's SQL Editor, run the contents of [`supabase/schema.sql`](./supabase/schema.sql).
3. In Project Settings → API Keys, copy the **Project URL** and a **publishable key** (or the legacy `anon` key).
4. Put them in `.env.local`:

   ```dotenv
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   ```

The publishable/anon key is intended for browser use. **Never use or publish the `service_role` or secret key.** Row-level security allows visitors to insert valid RSVP responses only; it does not allow them to list, edit, or delete responses. To review registrations, sign in to Supabase and open Table Editor → `rsvps`.

## Deploy with Cloudflare Pages

1. Push this repository to GitHub and import it into Cloudflare Pages.
2. Choose **Vite** (or configure the build command as `npm run build` and the output directory as `dist`).
3. In the Pages project's Settings → Environment variables, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for Production (and Preview if desired).
4. Deploy. Changes pushed to the connected branch will build and publish automatically.

Vite embeds `VITE_` variables in the public site at build time. Only the publishable/anon key belongs there. Supabase free-tier limits apply.
