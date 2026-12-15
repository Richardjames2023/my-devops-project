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

1. **Use the existing production-backed agent workspace.** Keep the existing delivery-agent login, assignments, profile, availability, delivery status and history backed by the authenticated delivery-agent APIs. Preserve the existing visual design and do not introduce a second driver UI.
2. **Add the Android native bridge.** Implement permission-aware location tracking, lifecycle handling, secure delivery-agent session handoff, and an Android foreground location service with a persistent notification. A browser geolocation watch alone is not sufficient for dependable background tracking.
3. **Add Google navigation integration.** Verify Google Navigation SDK / Navigation Connect availability and requirements for the deployment region and chosen app distribution model. Configure the Google Cloud project, API restrictions, Android package identity, app verification and driver consent as required. Keep all service-account credentials on the backend.
4. **Persist and display location.** Add an authenticated, delivery-agent-scoped location ingestion path with validation, rate limiting, deduplication, timestamps and retention controls. Reuse the existing delivery tracking event history where appropriate; never trust a delivery ID supplied by the client without checking that it is assigned to the authenticated delivery-agent account.
5. **Build and test the private APK.** Test permission denial/revocation, app backgrounding, device reboot, network loss/recovery, token expiry, battery restrictions, trip completion and location freshness on real Android devices.

## Important security and deployment requirements

- Do not embed Google service-account JSON, private keys, or backend secrets in the Android app.
- Authenticate using the dedicated delivery-agent account/session, not a staff session. The backend must verify that the authenticated delivery-agent account is assigned to the delivery before accepting location updates.
- Collect location only during an active delivery/trip and make the tracking state visible to the agent.
- Use HTTPS for the hosted workspace and API.
- The Android app can be privately distributed as an APK for the pilot; Play Store publication is not required for the first test.
- The remote workspace URL must be a production HTTPS origin. Capacitor's remote URL is being used here for the private pilot so the existing Next.js interface remains the single UI implementation.
