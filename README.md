# Microcosm runs

A Next.js application on Vercel displaying the actual Orrery React component.
It reads Orrery graph files through its own server from the collector's Orrery
read service ("Reading graph documents from the collector"), or, on a
development server, from a local directory ("Viewing local Microcosm
output"). It verifies each graph's digest, shows where the graph came from,
and keeps selection/filter state in linkable URL fragments. It only reads:
nothing uploads to it, and it keeps no store of its own. It does not embed
generated HTML or accept population datasets.

## Environment

| Scope                        | Required configuration          | Source                                                                |
| ---------------------------- | ------------------------------- | --------------------------------------------------------------------- |
| All Vercel deployments       | `VERCEL_OIDC_TOKEN`             | Vercel's enabled project OIDC integration                             |
| Collector reads              | Four settings, one table below  | Vercel project environment variables, per scope                       |
| Staff sign-in (optional)     | Three settings, one table below | Vercel Production environment variables only; all three are sensitive |
| Local development (optional) | `MICROCOSM_RUNS_LOCAL_DIR`      | Set by hand when starting the development server                      |

Do not set `NEXT_PUBLIC_*` credentials. The Vercel project's framework is
Next.js, and its deployment protection is off, so the viewer is public;
licensed runs' documents go only to signed-in staff ("Staff sign-in for
licensed runs").

To run it locally:

```sh
bun install --frozen-lockfile
bun run dev
```

## Reading graph documents from the collector

The collector builds an Orrery graph document from each build's submitted
inputs and serves it through its Orrery read service, a separate Cloud Run
service that only this app's own Google identity may call (the collector
README's "Serving Orrery graph files"). With `MICROCOSM_RUNS_GRAPH_SOURCE`
set to `collector`, this app reads from it:

- **Which ID.** `/runs/{run_id}/` asks the read service for the run's
  documents. Run IDs follow the collector's rule, so they may also hold `.`
  and `:`. If the read service has no document for the ID, the run is not
  found (404). If it answers with an error, the answer is a 503. Next.js
  redirects `/runs/<id>/` to `/runs/<id>` when
  the ID ends like a file name (`.stage1`); the viewer puts the trailing
  slash back in the address, so the graph's relative links stay in the run.
- **Which document.** The run's newest document is shown;
  `?document=<submission_id>/<document_sha256>` shows another of the run's
  documents, and the provenance panel lists them all with their dates.
- **Provenance.** The panel above the graph shows the source, the run, the
  build (country code and build ID), whether the document is its build's
  current one, the submission, when it was recorded, its SHA-256 and size,
  the Orrery version that validated it, the Microcosm commit its projection
  was copied from, and the collector's version. A document the collector
  rebuilt from a past build's staged inputs (`reconstructed: true`) is marked
  "Reconstructed". For a local directory's publication, it shows the
  publication ID, when its inventory was written, and its inventory and graph
  SHA-256.
- **Licensed runs.** Only signed-in staff see documents the read service
  marks `private` ("Staff sign-in for licensed runs"). Everyone else is sent
  only `public` ones: a run whose documents are all private, or a selection
  naming a private document, answers 401 `sign_in_required` (404 where this
  deployment offers no sign-in). Each served file's visibility is checked
  again when it is fetched: one the read service now marks `private` goes
  only to staff.
- **Run list.** The homepage lists the runs the collector holds documents
  for, newest first, from `GET /api/runs/`. That route reads the read
  service's listing without a run or build ID (microcosm-collector#70), 50
  documents at a time.
  - **Rows:** one per run, from its newest document on the page that this
    viewer may see. Each row shows the run ID, linking to its page, the
    build ID, the country code and the date, and is marked "Reconstructed"
    when that document is.
  - **Who sees what:** staff see every run. Everyone else sees runs with a
    `public` document, plus "Sign in with Google" where this deployment
    offers sign-in.
  - **More runs:** "More runs" asks `GET /api/runs/?before=<next_before>`.
    - **Route:** a read service page that shows this viewer no documents,
      such as a page of private documents for a signed-out visitor, is
      followed by the next one, up to four pages in one answer.
    - **Browser:** an answer that adds no run not already listed is
      followed by another, up to three requests for one "More runs" and for
      the first load. Each answer is shown as it arrives. If a later
      request fails, the runs already read stay, and "More runs" tries
      again from there.
    - **Refused cursors:** a cursor the read service refuses answers 400
      `invalid_cursor`. If it refuses one it gave during the route's own
      reads, the answer is 503 `invalid_collector_response`.
  - **What the cursor shows:** `next_before` is the read service's own
    cursor, passed through unchanged. It holds the last listed document's
    time, SHA-256 and submission ID, so a signed-out visitor can read those
    three values for one private document per page. It doesn't name the
    document's run or build or hold any of its contents. But where this
    deployment offers sign-in, a run page answers 401 for a `?document=`
    naming a private document of that run, and 404 for any other run, so a
    visitor who guesses or tries listed run IDs can find which run holds it.
  - **Caching:** answers are `no-store`, and `private, no-store` for staff.
  - **Without a list:** with collector reads off, or a local directory, the
    route answers 404, and the homepage shows only its heading and its
    introductory sentence. It does the same when the first page of the list
    can't be read, for example before the read service has the listing.
- **Checks.** The server reads each file whole, keeping the parts as they
  arrive and hashing them on the way, at most the listed size for a document
  and 64 MiB for an upstream file, and sends it only if the
  SHA-256 of the body equals both the `ETag` and the listed document SHA-256
  (or the SHA-256 in an upstream file's name). The read service sends its
  200 before its second read of the file, and a failed second read ends the
  body early, so nothing is trusted before the whole body has matched. The
  browser checks the graph's size and SHA-256 again.
- **Files and caching.** `/runs/{run_id}/graph.orrery.json?document=…` and
  `/runs/{run_id}/upstream-<sha256>.json` stream the checked parts: Vercel
  Functions refuse an unstreamed answer over 4.5 MB, but not a streamed one.
  Public files are sent with `Cache-Control: public, max-age=300` and no
  `s-maxage`, because the collector can later count a document private when
  a licensed submission with its run or build ID is recorded. Private files,
  and metadata for signed-in staff, are sent with
  `Cache-Control: private, no-store`, so no browser or shared cache keeps
  them. Other metadata is `no-store`. Evidence files stay in the collector's
  private storage, and documents carry no links to them.

**How this app calls the read service, without a stored key.** Whenever a
function instance has no unexpired ID token (on its first call, then about
once an hour), Google's Security Token Service exchanges the
deployment's Vercel OIDC token (read with `@vercel/oidc`) for a federated
access token, through a Workload Identity provider that
trusts only this project's production and preview deployments. The IAM
Credentials API's `generateIdToken` then issues an ID token of the reader
service account, with the read service's URL as its audience and the
account's email included. The instance keeps the ID token until five minutes
before it expires. No Google credential is stored in Vercel, and none reaches
the browser.

| Setting                                   | Value                                                                                          | Where the value lives                                                                                                         |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `MICROCOSM_RUNS_GRAPH_SOURCE`             | `collector` to read from the collector; unset, only a local directory can answer               | Vercel project environment variable, per scope; any other value refuses every read                                            |
| `COLLECTOR_ORRERY_READ_URL`               | The read service's URL: `https://` and a host, no path                                         | The collector environment's `gcloud run services describe <service>-orrery --region <region> --format 'value(status.url)'`    |
| `COLLECTOR_ORRERY_READER_SERVICE_ACCOUNT` | The reader service account's address                                                           | The collector repository's GitHub environment variable `TELEMETRY_ORRERY_READER_SERVICE_ACCOUNT`, in the matching environment |
| `GOOGLE_WORKLOAD_IDENTITY_PROVIDER`       | `projects/<project number>/locations/global/workloadIdentityPools/<pool>/providers/<provider>` | The Workload Identity provider in the collector's Google Cloud project that trusts this app's Vercel tokens                   |

Production uses the collector's production environment and preview
deployments use staging: set each variable separately in Vercel's Production
and Preview scopes, with that environment's values. When the source is
`collector`, a missing or malformed setting refuses every read with
`invalid_collector_configuration`, and so does any other source value,
including `publications`, which once named this app's own Blob store. Unset,
there is no source: every run is not found and the homepage lists none.
Local development reads local build output instead ("Viewing local Microcosm
output"); the Workload Identity provider refuses development deployments'
tokens.

## Staff sign-in for licensed runs

PolicyEngine staff sign in with their policyengine.org Google accounts to see
licensed runs' private graph documents, which this app's server reads from the
collector with its own identity, as above. Sign-in only decides what this app
sends to the browser: the collector never sees the person's identity.

- **Signing in.** "Staff sign-in" in the provenance panel, or the prompt on a
  licensed run, goes to `/api/auth/google/start/?next=<this page>`. That sends
  the person to Google with an authorization code request with PKCE (S256), a
  random state and nonce, the scopes `openid email`, and `hd=policyengine.org`
  as a hint. The state, nonce and PKCE verifier wait in a signed, ten-minute,
  host-only cookie named after the state
  (`__Host-microcosm-runs-sign-in-<state>`), so two sign-ins in one browser
  don't replace each other.
- **Coming back.** `/api/auth/google/callback/` requires the state to match
  that cookie, exchanges the code with the client secret and the PKCE
  verifier, and checks the ID token against Google's published keys. It must
  be issued by Google for this OAuth client, unexpired, carry the sign-in's
  nonce, and name a verified address on exactly `policyengine.org` (not a
  subdomain), with the `hd` claim saying `policyengine.org`. Tracker 4b · 2
  gives the OAuth client an internal consent screen, which limits sign-in to
  the organization's accounts; these checks don't rely on it. An ID token
  that can't be checked because Google's keys don't answer is a 502, not a
  refusal. The `hd` claim names the account's Google Workspace domain;
  policyengine.org is that Workspace's primary domain. The person then
  returns to the page they came from, which must be a path on this site.
- **The session.** An eight-hour `__Host-microcosm-runs-session` cookie
  (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`) holds the address,
  signed with HMAC-SHA-256 under `MICROCOSM_RUNS_SESSION_SECRET`. Nothing is
  stored on the server. "Sign out" posts to `/api/auth/sign-out/`, which
  refuses requests from other sites. Changing the session secret ends every
  session.
- **What staff get.** Their metadata lists the run's private documents too,
  and private files are sent to them with
  `Cache-Control: private, no-store` and `Vary: Cookie`. Public files keep
  their public caching,
  since their bytes are the same for everyone.

| Setting                         | Value                                                            | Where the value lives                                                                                                                                                                                                          |
| ------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GOOGLE_OAUTH_CLIENT_ID`        | `<number>-<id>.apps.googleusercontent.com`                       | The microcosm-runs OAuth client in the collector's Google Cloud project (tracker 4b · 2); a sensitive Vercel Production environment variable, so it can't be read back from Vercel; the client's page in Google Cloud shows it |
| `GOOGLE_OAUTH_CLIENT_SECRET`    | The OAuth client's secret                                        | The same OAuth client; a sensitive Vercel Production environment variable                                                                                                                                                      |
| `MICROCOSM_RUNS_SESSION_SECRET` | At least 32 random characters, such as `openssl rand -base64 48` | Generated by hand (tracker 4b · 5); a sensitive Vercel Production environment variable                                                                                                                                         |

Set all three in Vercel's Production environment only, and leave all three
unset in Preview. With none of them, a deployment offers no sign-in: the
sign-in routes answer 404 `sign_in_unavailable`, the provenance panel shows no
sign-in link, and only public documents are shown, so preview deployments
never show licensed runs. Some but not all, or a malformed value, also turns
sign-in off, but its routes answer 503 `invalid_sign_in_configuration`; public
runs stay readable either way. Google returns only to redirect URIs registered
on the OAuth client, and only production's
`https://<production domain>/api/auth/google/callback/` is registered, so
sign-in works only on the production domain.

## Viewing local Microcosm output

To view graphs from a local Microcosm build without collector authentication,
point the development server at a directory of preserved publications:

```sh
MICROCOSM_RUNS_LOCAL_DIR=/path/to/publications bun run dev
```

The directory, or any directory directly inside it, holds one publication: its
`orrery.upload.json` inventory and the files that inventory lists, as Microcosm
wrote them to `orrery-publication/` in a build's attempt evidence. Microcosm
builds no longer make Orrery documents, so only attempts preserved from
before that change have these files. Open
`http://localhost:3014/runs/<publication_id>/`. The metadata and file routes
then read from disk and check each file's size, SHA-256, JSON, Orrery parsing
and source references. Files the inventory does not list are never served. A
production server refuses this setting.

## Validation and deployment

```sh
bun run format:check
bun run lint
bun run typecheck
bun test
bun run build
```

Tests use app-owned synthetic graphs, fake collector replies, and temporary
local directories. They include the run routes, digest and size checks,
source references, licensed runs and staff sign-in, the run list, and deep
links. They do not import or test Microcosm.

Production deploys only from `main`, through the release workflow below.

For visual verification, run the local preview at http://localhost:3014 and
inspect a local directory's graph manually. Automated checks do not use a
browser, screenshots, or rendered-DOM inspection.

## Releases

Each pull request adds a changelog fragment named
`changelog.d/<name>.<type>.md`, where the type is `breaking`, `added`,
`changed`, `fixed` or `removed`. `.github/check-changelog.sh` refuses a pull
request without one.

`push.yaml` runs twice for each merge to `main`:

1. On the merge commit, it bumps the version in `package.json`: a major bump
   for a breaking fragment, a minor bump for an added or removed fragment, and a
   patch bump otherwise. It collects the fragments into `CHANGELOG.md` and
   commits the result as "Update microcosm-runs" using the PolicyEngine GitHub
   App, which may bypass the `main` ruleset.
2. On that commit, it runs every check, tags the commit with the bare version
   (for example `0.2.0`), then builds and deploys that commit to Vercel
   production and checks the public homepage. Each step starts only after the
   one before succeeds.

The deploy job uses `VERCEL_TOKEN` from the GitHub `Production` environment,
which only `main` can use. `vercel.json` turns off Vercel's own production
deploys from `main`, so production never skips the checks; pull request
previews still deploy.
