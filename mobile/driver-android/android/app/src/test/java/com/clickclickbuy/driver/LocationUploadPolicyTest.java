package com.clickclickbuy.driver;

import org.junit.Test;
import static org.junit.Assert.*;

public class LocationUploadPolicyTest {
    @Test public void expiresBeforeBackendTenMinuteLimit() {
        long now = 1_000_000L;
        assertFalse(LocationUploadPolicy.isExpired(now - LocationUploadPolicy.MAX_AGE_MS, now));
        assertTrue(LocationUploadPolicy.isExpired(now - LocationUploadPolicy.MAX_AGE_MS - 1, now));
    }

    @Test public void retryDelayUsesBoundedExponentialBackoff() {
        assertEquals(5_000L, LocationUploadPolicy.retryDelayMs(1));
        assertEquals(10_000L, LocationUploadPolicy.retryDelayMs(2));
        assertEquals(20_000L, LocationUploadPolicy.retryDelayMs(3));
        assertEquals(40_000L, LocationUploadPolicy.retryDelayMs(4));
        assertEquals(60_000L, LocationUploadPolicy.retryDelayMs(5));
        assertEquals(60_000L, LocationUploadPolicy.retryDelayMs(8));
    }
}
