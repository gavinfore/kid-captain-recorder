# Kid Captain Recorder

Starter site for the Scheyer Family Kid Captain Program recording feature (Technify).
Built with Next.js, hosted on Vercel, videos stored in Mux.

## Run it locally
1. `npm install`
2. Copy `.env.example` to `.env.local` (Mux keys can stay blank at first)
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

## Workflow
- Branch off `main`, open a pull request, get one review, then merge.
- Every PR gets a Vercel preview link. Merging to `main` deploys production.
- Secrets (Mux keys) go in Vercel > Project > Settings > Environment Variables. Never commit them.

## Next steps
- [ ] Jason/Lorena: test the recorder on Chrome, Safari, and iPhone
- [ ] Shree: add Mux keys in Vercel, confirm uploads land in Mux, set `APP_URL`
- [ ] Pranika: apply designs to landing, record, and thanks pages
- [ ] Add login before real families use it (who can record, who can watch: confirm with Ryan)
- [ ] Build the admin page with signed playback
- [ ] Apply any requirements from the Duke Hospital privacy review
