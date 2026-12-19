# Kid Captain Recorder

Starter site for the Scheyer Family Kid Captain Program recording feature (Technify).
Built with Next.js, hosted on Vercel, videos stored in Mux.

## Run it locally
1. `npm install`
2. Copy `.env.example` to `.env.local` (Mux keys can stay blank at first; see **Setting up Mux** below)
3. `npm run dev` and open http://localhost:3000

## What's here
| Path | What it is | Owner |
| --- | --- | --- |
| `src/app/page.tsx` | Landing page (placeholder copy) | Pranika (design), Jason/Lorena |
| `src/app/record/page.tsx` | Record page | Jason/Lorena |
| `src/components/Recorder.tsx` | Working in-browser recorder: camera preview, record, stop, re-record, submit | Jason/Lorena |
| `src/app/api/upload/route.ts` | Creates a Mux direct upload URL | Shree |
| `src/app/thanks/page.tsx` | Confirmation page | Jason/Lorena |
| `src/app/admin/page.tsx` | Placeholder for viewing submissions | Shree + Jason/Lorena |

## How upload works
Browser records video -> asks `/api/upload` for a one-time Mux URL -> uploads the file straight to Mux.
Video never goes through Vercel (Vercel functions reject request bodies over 4.5 MB).

## Setting up Mux (Shree)
Until this is done, recording works but **Submit fails** with "Mux is not configured yet", and no videos are saved.

**1. Create an access token in Mux**
1. Log in to https://dashboard.mux.com and pick the environment at the top (use **Production** for the real site).
2. Go to **Settings > Access Tokens** and click **Create token** (you need to be an admin on the Mux account).
3. Give it a name like `kid-captain-recorder` and tick **Mux Video: Read and Write**.
   Also tick **System: Write** if you'll build the admin page now (it's needed to make signing keys for private playback).
4. Copy the **Token ID** and **Secret Key** right away. Mux only shows the secret once.

**2. Add the keys to Vercel**
In Vercel, open the project > **Settings > Environment Variables** and add:

| Name | Value | Environments |
| --- | --- | --- |
| `MUX_TOKEN_ID` | Token ID from step 1 | Production, Preview, Development |
| `MUX_TOKEN_SECRET` | Secret Key from step 1 | Production, Preview, Development |
| `APP_URL` | The real site URL, e.g. `https://kid-captain-recorder.vercel.app` (no slash at the end) | Production |

Leave `APP_URL` off Preview: preview links have their own URLs, and when it isn't set uploads are allowed from any site, which is fine for testing.

**3. Redeploy and test**
1. Vercel only picks up new variables on the next deploy: go to **Deployments**, click **...** on the latest one, and choose **Redeploy**.
2. Open the site, record a short video, and press **Submit**. You should land on the thank-you page.
3. In the Mux dashboard, open **Video > Assets**. The new video should be there, with a **signed** playback policy (private).

**For local testing:** put the same two keys in `.env.local` (never commit that file).

**Never** put the keys in the code, in a commit, or in a chat. If a secret leaks, revoke the token in Mux and make a new one.

## Workflow
- Branch off `main`, open a pull request, get one review, then merge.
- Every PR gets a Vercel preview link. Merging to `main` deploys production.
- Secrets (Mux keys) go in Vercel > Project > Settings > Environment Variables. Never commit them.

## Next steps
- [x] Jason/Lorena: test the recorder on Chrome, Safari, and iPhone
- [ ] Shree: add Mux keys in Vercel, confirm uploads land in Mux, set `APP_URL`
- [ ] Pranika: apply designs to landing, record, and thanks pages
- [ ] Add login before real families use it (who can record, who can watch: confirm with Ryan)
- [ ] Build the admin page with signed playback
- [ ] Apply any requirements from the Duke Hospital privacy review
