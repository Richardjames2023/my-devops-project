package com.clickclickbuy.driver;

/** Pure upload retry policy shared by the location service and JVM unit tests. */
final class LocationUploadPolicy {
    static final long MAX_AGE_MS = 9 * 60 * 1000L;
    static final long INITIAL_RETRY_MS = 5_000L;
    static final long MAX_RETRY_MS = 60_000L;

    private LocationUploadPolicy() {}

    static boolean isExpired(long recordedAtMs, long nowMs) {
        return nowMs - recordedAtMs > MAX_AGE_MS;
    }

    static long retryDelayMs(int failedAttempts) {
        int exponent = Math.max(0, Math.min(failedAttempts - 1, 4));
        return Math.min(MAX_RETRY_MS, INITIAL_RETRY_MS * (1L << exponent));
    }

    static boolean shouldStopTracking(int status) {
        return status == 401 || status == 404 || status == 409;
    }

    static boolean shouldRetryHttpStatus(int status) {
        return status == 408 || status == 429 || status >= 500;
    }
}
