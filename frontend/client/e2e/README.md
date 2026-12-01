# Customer authentication browser tests

These Playwright tests exercise the customer-facing verification journeys in a real Chromium browser. API responses and Google, Facebook, and Turnstile SDKs are mocked: the suite verifies storefront behavior and request payloads without sending email or contacting live identity providers.

From `frontend/client`, install the runner outside the project so the application's pnpm lockfile remains unchanged:

```bash
npm install --prefix /tmp/clickclickbuy-e2e --no-save @playwright/test
NODE_PATH=/tmp/clickclickbuy-e2e/node_modules /tmp/clickclickbuy-e2e/node_modules/.bin/playwright install chromium
NODE_PATH=/tmp/clickclickbuy-e2e/node_modules /tmp/clickclickbuy-e2e/node_modules/.bin/playwright test
```

The Playwright config starts the Next.js development server with test-only public configuration and a local API origin. Every API request in these tests is intercepted by Playwright; no backend or Resend credentials are required.

The suite covers:
- successful email verification and single-request behavior under React Strict Mode;
- expired verification links and recovery navigation;
- blocked unverified login and resend;
- registration conflict, privacy-preserving messaging, and resend;
- Google and Facebook pending-verification responses and resend.

These are mocked browser integration tests, not proof of live backend persistence, real Google/Meta OAuth configuration, or Resend delivery. Those still require a separately configured staging environment and a safe test mailbox.
