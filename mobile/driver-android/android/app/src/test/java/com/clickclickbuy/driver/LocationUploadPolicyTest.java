package com.clickclickbuy.driver;

import org.junit.Test;
import static org.junit.Assert.*;

public class LocationUploadPolicyTest {
    @Test public void expiresBeforeBackendTenMinuteLimit() {
        long now = 1_000_000L;
        assertFalse(LocationUploadPolicy.isExpired(now - LocationUploadPolicy.MAX_AGE_MS, now));
        assertTrue(LocationUploadPolicy.isExpired(now - LocationUploadPolicy.MAX_AGE_MS - 1, now));
    }

    @Test public void stopsTrackingForInvalidCredentialOrDeliveryResponses() {
        assertTrue(LocationUploadPolicy.shouldStopTracking(401));
        assertTrue(LocationUploadPolicy.shouldStopTracking(404));
        assertTrue(LocationUploadPolicy.shouldStopTracking(409));
        assertFalse(LocationUploadPolicy.shouldStopTracking(429));
        assertFalse(LocationUploadPolicy.shouldStopTracking(500));
    }

    @Test public void retriesTransientHttpResponsesOnly() {
        assertTrue(LocationUploadPolicy.shouldRetryHttpStatus(408));
        assertTrue(LocationUploadPolicy.shouldRetryHttpStatus(429));
        assertTrue(LocationUploadPolicy.shouldRetryHttpStatus(500));
        assertTrue(LocationUploadPolicy.shouldRetryHttpStatus(503));
        assertFalse(LocationUploadPolicy.shouldRetryHttpStatus(400));
        assertFalse(LocationUploadPolicy.shouldRetryHttpStatus(401));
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
