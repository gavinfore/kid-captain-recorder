# Kid Captain Recorder

Video submission site for the Scheyer Family Kid Captain Program recording feature (Technify).
Built with Next.js, hosted on Vercel, videos stored in Mux.

## Run it locally
1. `npm install`
2. Copy `.env.example` to `.env.local` (Mux keys can stay blank at first; see **Setting up Mux** below)
3. `npm run dev` and open http://localhost:3000

## What's here
| Path | What it is | Owner |
| --- | --- | --- |
| `src/app/page.tsx` | Video cheer landing page | Pranika (design), Jason/Lorena |
| `src/app/record/page.tsx` | Record page | Jason/Lorena |
| `src/components/Recorder.tsx` | Working in-browser recorder: camera preview, record, stop, re-record, submit | Jason/Lorena |
| `src/app/api/upload/route.ts` | Creates a Mux direct upload URL | Shree |
| `src/app/thanks/page.tsx` | Confirmation page | Jason/Lorena |

## Existing videos

Choose an MP4, MOV or WebM up to 500 MB. The browser checks for playable video, an identifiable audio track and a duration of at most 120 seconds. A rejected replacement keeps the previous selection. No camera access is needed. Portrait clips retain their original framing. Only Submit sends the file.

These checks run in the browser. Before publishing user submissions, verify duration and tracks again on the resulting Mux asset in the backend. Test phone codecs on target browsers.

## How upload works
Browser records or validates a local video -> asks `/api/upload` for a one-time Mux URL -> uploads the file straight to Mux.
Video never goes through Vercel (Vercel functions reject request bodies over 4.5 MB).

## Setting up Mux (Shree)
Until this is done, recording works but **Submit video** returns a retry message, and no videos are saved.

**1. Create an access token in Mux**
1. Log in to https://dashboard.mux.com and pick the environment at the top (use **Production** for the real site).
2. Go to **Settings > Access Tokens** and click **Create token** (you need to be an admin on the Mux account).
3. Give it a name like `kid-captain-recorder` and tick **Mux Video: Read and Write**.
4. Copy the **Token ID** and **Secret Key** right away. Mux only shows the secret once.

**2. Add the keys to Vercel**
In Vercel, open the project > **Settings > Environment Variables** and add:

| Name | Value | Environments |
| --- | --- | --- |
| `MUX_TOKEN_ID` | Token ID from step 1 | Use separate test and production credentials |
| `MUX_TOKEN_SECRET` | Secret Key from step 1 | Use separate test and production credentials |
| `APP_URL` | The real site URL, e.g. `https://kid-captain-recorder.vercel.app` (no slash at the end) | Production |

Leave `APP_URL` unset for previews and local development to use the request origin. This origin check does not authenticate contributors. Keep production credentials out of untrusted builds.

**3. Redeploy and test**
1. Vercel only picks up new variables on the next deploy: go to **Deployments**, click **...** on the latest one, and choose **Redeploy**.
2. Open the site, record a short video, and press **Submit video**. You should land on the thank-you page.
3. In the Mux dashboard, open **Video > Assets**. The new video should be there, with a **signed** playback policy (private).

**For local testing:** put the same two keys in `.env.local` (never commit that file).

**Never** put the keys in the code, in a commit, or in a chat. If a secret leaks, revoke the token in Mux and make a new one.

## Workflow
- Branch off `main`, open a pull request, get one review, then merge.
- Every PR gets a Vercel preview link. Merging to `main` deploys production.
- Secrets (Mux keys) go in Vercel > Project > Settings > Environment Variables. Never commit them.

## Next steps
- [ ] Recheck the redesigned recorder on desktop Chrome, Safari and a real iPhone
- [ ] Shree: add Mux keys in Vercel, confirm uploads land in Mux, set `APP_URL`
- [ ] Pranika: apply designs to landing, record, and thanks pages
- [ ] Add login before real families use it (who can record, who can watch: confirm with Ryan)
- [ ] Build the admin page with signed playback
- [ ] Apply any requirements from the Duke Hospital privacy review

## Recorder checks

Run `npm ci`, `npx playwright install chromium`, and `npm run build`.
Start the server with `npm start -- -H 127.0.0.1`, then run `npm run test:recorder`
in another terminal. Chromium uses fake camera and microphone tracks. The suite
intercepts upload requests and does not need Mux credentials. Set `CHROMIUM_PATH`
to use a local Chromium executable.

The prompts are optional and stay in the browser. A take lives in memory only.
Retaking keeps the previous video until a new nonempty recording finishes.
Canceling a transfer cannot retract data already received by Mux. Before launch,
test interrupted uploads and verify receipt in a dedicated Mux test environment
using non-personal footage. Confirm contributor eligibility, consent, moderation,
access controls, retention and abuse prevention with the program team.

### Device and network behavior

- The mic meter analyzes the live input locally and warns after about 3.5 seconds of silence. Use replay to check the recorded sound. A missing meter does not disable recording.
- After permission, browsers reporting multiple cameras show **Switch camera** before recording. Only the front preview is mirrored. If the other facing mode is unavailable, the recorder tries to restore the previous camera.
- **Download recording** saves the browser's original WebM or MP4. The file remains on the user's device. **Record again** asks for confirmation before reopening the camera.
- Offline users can record, review and download. Submitting requires a connection. An interrupted transfer automatically resumes when connectivity returns, with bounded retries for transient failures. Cancel stops automatic retries. Submitting the same take again checks the existing session first.
- [Mux direct uploads](https://www.mux.com/docs/guides/upload-files-directly) use sequential 2 MiB chunks. After an uncertain response, the client sends a zero-byte status request and uses the returned range to resume. The take and URL exist only in this page's memory. Reloading or closing the page loses them. An expired URL requires starting a fresh upload.
- Before release, test both physical cameras, mic levels, downloads and an offline/online transition on iOS Safari and Android Chrome. Use a non-personal clip in a test Mux environment and verify the upload endpoint exposes the Range response header and creates a single playable asset.
