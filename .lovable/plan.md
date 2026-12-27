# Repair DestroAI Preview and Restore Homepage Visuals

## Goal
Restore the DestroAI Lovable preview without removing existing features or weakening the Firecrawl integration. The homepage, landing intro, ambient visuals, and desktop cursor should appear in the conditions where the app intends them to run.

## Confirmed evidence
- The working tree is clean at `a3be1e9`, which is also the connected `main` commit. That commit changed Firecrawl search and chat/research server code, not the homepage or visual layers.
- Current preview telemetry has no captured 5xx requests or error logs, and no active preview viewer was available. An unauthenticated direct preview request returns 401, so the current failure has not yet been reproduced against the protected preview page.
- The root layout mounts the ambient background, cosmic layer, and interaction effects. The custom cursor and motion effects intentionally honor reduced-motion settings; the cursor also requires a fine pointer. The landing intro is skipped when reduced motion is enabled.
- A prior preview investigation recorded `ReferenceError: window is not defined` from the CodeSandbox Nodebox bundle during homepage server rendering after `ee7fc2e`. Check whether that issue still occurs; do not assume the Firecrawl commit caused it.
- Firecrawl is linked to this project through Lovable's gateway. Existing chat and research search code calls the shared Firecrawl-first helper.

## Build sequence
1. Preserve the current clean state as a non-destructive backup reference to `a3be1e9`. Keep that commit in history; do not rewrite history.
2. Reproduce the homepage failure in the running browser and inspect the associated server, browser, and build diagnostics. Capture the precise exception and import/request path before selecting a fix.
3. Fix the confirmed cause while preserving the affected feature. If the prior browser-only CodeSandbox import problem is reproduced, keep those libraries client-only rather than removing the coding workspace. If another cause appears, fix that cause instead.
4. Verify the home shell renders its ambient mountain scene, effects, and intro with normal motion and a desktop pointer. Check reduced-motion and touch-pointer behavior separately, preserving their accessibility safeguards. Restore any visual layer hidden by the page-level error state or an unintended setting.
5. Keep Firecrawl search on the existing server-side gateway path and preserve the existing source/error handling. Run one real web-search chat query and one Deep Research query; confirm fetched source links appear and report any provider/configuration failure honestly.
6. Run TypeScript checks, the existing automated test suite, and the production build. Add focused regression coverage for any changed logic, then re-check the homepage and both search flows in the browser.
7. Update `roadmap.md` with the preview and homepage-visuals task, commit the fix normally, and verify Lovable syncs the commit to the connected branch. Do not force-push, rebase, or publish the app.

## Technical details
- Keep browser-only libraries behind client-side loading boundaries; keep Firecrawl credentials and requests server-side.
- Use the existing search helper for both `/api/chat` and `/api/research`; do not replace the connector or bypass its gateway.
- The Firecrawl connection is currently linked, so no additional connection setup is indicated. If a live search test reveals a provider-side requirement, report the exact requirement without exposing keys.
- Preserve `a3be1e9` as an ancestor of the fix so the current repository can be restored without undoing or rewriting prior commits.
