# Destro AI — Advanced Workspace

## Goal
Extend Destro AI without disturbing the existing chat, account, mountain themes, saved history, or Firecrawl search. Make each new capability real, account-scoped, and usable from the app.

## Build sequence
1. **Research workspace:** finish the existing research experience with visible source trust/date tags and disagreement notices; add fact-check and side-by-side compare modes, saved notes, refresh/change summaries, and Markdown/PDF/DOCX exports. Citations remain limited to pages actually fetched.
2. **Chat upgrades:** add private optional memory with review/edit/delete controls; add supported document and image attachments with real extraction, progress, size/type checks, and clear OCR/paywall limits; add web-search controls with clickable fetched sources.
3. **Personalization:** expand settings to save theme, response length, language, tone, model, and custom instructions; apply choices to replies and honor them consistently.
4. **Voice:** add a spoken start/stop conversation using a documented masculine North American voice and a welcoming mountain-guide persona; handle permission, interruption, and call cleanup states.
5. **Code workspace:** add an isolated managed sandbox for writing, previewing, and testing code; never execute user code in the app server. Show execution limits and failures clearly.
6. **Personal integrations:** let each signed-in user connect their own Google Calendar and Notion accounts. Keep credentials server-side and encrypted; request confirmation before creating, changing, or sending anything. Calendar/Notion OAuth clients may need workspace-owner setup before connections can be enabled.
7. **Verification and limits:** add tests for rules and feature logic, run the tests, and manually exercise chat, research, uploads, voice, sandbox, personalization, and integration confirmation flows where real provider access is available. Document limits and any setup-dependent flow honestly.

## Technical direction
- Keep the existing TanStack Start, Lovable Cloud, Supabase-backed account data, and AI Gateway patterns; use the existing Firecrawl fetcher for research and citations.
- Use additive database changes with owner-only access policies and grants. Store personal data per signed-in user; do not expose connector credentials to the browser.
- Use the managed code-sandbox interface, not local or server-side evaluation of arbitrary code.
