# Studio architecture

## Boundaries

| Address | Job | Access |
| --- | --- | --- |
| srcincotta.com/nyc | Client scheduling link | Public |
| auth.srcincotta.com | Fixed entry to the gallery | Studio members |
| media.srcincotta.com | Screenshots, portfolio, project index | Same studio members |
| finance.srcincotta.com | Proposed deposit reconciliation | Separate policy, no data connected |
| agent.srcincotta.com | Reserved for an assistant | Owner only, separate application and audience |

One Cloudflare Access application covers the two shared names. Google authenticates the user. Cloudflare issues browser sessions and the Worker validates the signed assertion on every request including original files. The entry host redirects only to a fixed path. No shared parent-domain cookie or homegrown password service. Separate devices, profiles, session expiry and stricter application policies can require sign-in again. Never attach finance or a privileged agent to this shared audience by default.

## Build and release

1. Run `node --test test.mjs`. This writes bundle.mjs from worker.mjs, viewer.js, studio.svg and portfolio.html. The tests use disposable keys and synthetic identities.
2. Keep both exact hostnames behind Google-only Access with the same explicit allowlist. Bind TEAM_URL to the Access issuer origin, ACCESS_AUD to this app's audience, MEMBERS to comma-separated allowed emails and ARCHIVE to a private KV namespace. Keep workers.dev and previews disabled.
3. Store each approved PNG by SHA-256. The private studio-v2 KV JSON contains keys (ordered digest array) and page (trusted, reviewed HTML with the viewer placeholder). Treat this template as code. Do not inject uploaded HTML or untrusted captions. Keep raw screenshots and credentials out of Git. The original URL resolves by one-based position, so append only. Keep the dated gallery immutable when adding a new collection.
4. Deploy bundle.mjs as a module Worker. Confirm signed-out requests for both the gallery and a direct PNG require login. Test both allowed accounts separately, then test a denied account. Confirm the public booking path stays public. Roll back the Worker version if these checks fail, keeping Access in place.

## Shared work

Use gwasai/oss as a proposed catalog upstream, alongside its existing git/orgs, git/repos and git/people maps. The organization map points into crhvc/oss. Resolve ownership and canonical URLs before publishing a registry at gwasai.com/oss. registry.json is a local candidate. Promote a component after a second consumer exercises it, tests pass, and licensing is agreed. Pin releases per consumer.

A request starts with a concrete example, desired outcome and acceptance test. Keep one issue per reusable change, link consumer-specific examples with permission, then review a single patch upstream. Contributors use their own sessions. Share work products and decisions. Keep credentials, chat exports, personal preferences and customer records separate.

## Media and payments

Link out to credited portfolio pages. For licensed large scans retain the original privately, build a multiresolution IIIF tile pyramid, and load only visible tiles in a deep zoom viewer. Apply authorization to manifests, tiles and downloads. Render only reviewed SVG assets on this origin.

A payment QR code starts a payment. Record a deposit only against a confirmed transaction from an authorized source. Match by booking reference, amount and currency, deduplicate by provider transaction ID, queue unmatched records, and track refunds separately. Do not put client details into public URLs or Git.

## Context intake

Run `python3 context_index.py /path/to/conversations.json` locally per account. The result is a private topic count. Review selected conversations on the source account and share only approved decisions, constraints, dates and redacted examples. Keep a short decision log with superseded entries marked. Never load another person's archive into a shared workspace without their permission.
