# ClickClickBuy Driver for Android

This is a thin Capacitor Android shell for the existing `/delivery-agent` workspace in `frontend/admin`. It is deliberately not a second driver UI: the existing page, styling, navigation, and backend integration remain the source of truth.

## Current status

- Android wrapper scaffold created.
- Application ID: `com.clickclickbuy.driver` (provisional; confirm before the first distributed APK because changing it later changes the Android application identity).
- The wrapper can load the deployed agent workspace through Capacitor's remote server URL.
- No APK has been built or distributed yet.
- Native background GPS and Google Navigation Connect are not enabled by this scaffold. They require the next implementation stages and real Google Cloud/app registration.

## Configure the hosted agent workspace

From this directory, install dependencies and provide the deployed HTTPS URL of the existing agent page:

```sh
npm install
CLICKCLICKBUY_AGENT_URL=https://YOUR-ADMIN-HOST/delivery-agent npx cap add android
CLICKCLICKBUY_AGENT_URL=https://YOUR-ADMIN-HOST/delivery-agent npx cap sync android
npx cap open android
```

Replace the placeholder with the real HTTPS deployment URL. Do not use localhost for a distributed APK. The API must also be reachable from the device over HTTPS.

The `www/index.html` file is a safe local fallback shown when no remote URL is configured; it is not a replacement driver interface.

## Implementation stages

1. **Make the existing agent workspace production-backed.** Replace sample assignments, hard-coded profile/history and local-only status changes with the authenticated delivery-agent APIs. Preserve the existing visual design.
2. **Add the Android native bridge.** Implement permission-aware location tracking, lifecycle handling, secure session handoff, and an Android foreground location service with a persistent notification. A browser geolocation watch alone is not sufficient for dependable background tracking.
3. **Add Google navigation integration.** Verify Google Navigation Connect availability for the deployment region and configure the Google Cloud project, service account, Android package identity, app verification and driver consent. Keep all service-account credentials on the backend.
4. **Persist and display location.** Add an authenticated, agent-scoped location ingestion path with validation, rate limiting, deduplication, timestamps and retention controls. Reuse the existing delivery tracking event history where appropriate; do not trust a delivery ID supplied by the client without checking that it is assigned to the authenticated agent.
5. **Build and test the private APK.** Test permission denial/revocation, app backgrounding, device reboot, network loss/recovery, token expiry, battery restrictions, trip completion and location freshness on real Android devices.

## Important security and deployment requirements

- Do not embed Google service-account JSON, private keys, or backend secrets in the Android app.
- Require authenticated staff sessions and verify the caller's delivery-agent role and assignment server-side.
- Collect location only during an active delivery/trip and make the tracking state visible to the agent.
- Use HTTPS for the hosted workspace and API.
- The Android app is privately distributed as an APK for the pilot; Play Store publication is not required for the first test.
- The remote workspace URL must be a production HTTPS origin. Capacitor's remote URL is being used here for the private pilot so the existing Next.js interface remains the single UI implementation.
