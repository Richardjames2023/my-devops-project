package com.clickclickbuy.driver;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;
import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;
import com.google.android.gms.location.FusedLocationProviderClient;
import com.google.android.gms.location.LocationCallback;
import com.google.android.gms.location.LocationRequest;
import com.google.android.gms.location.LocationResult;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;
import com.google.android.gms.common.ConnectionResult;
import com.google.android.gms.common.GoogleApiAvailability;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class DeliveryLocationService extends Service {
    public static final String ACTION_START = "com.clickclickbuy.driver.TRACKING_START";
    public static final String ACTION_STOP = "com.clickclickbuy.driver.TRACKING_STOP";
    public static final String ACTION_UPDATE_NOTIFICATION = "com.clickclickbuy.driver.TRACKING_UPDATE_NOTIFICATION";
    public static final String EXTRA_DELIVERY_ID = "deliveryId";
    public static final String EXTRA_TOKEN = "trackingToken";
    public static final String EXTRA_API_BASE_URL = "apiBaseUrl";
    public static final String EXTRA_ORDER_REFERENCE = "orderReference";
    public static final String EXTRA_DELIVERY_STATUS = "deliveryStatus";
    public static final String EXTRA_NOTIFICATION_UPDATE_ID = "notificationUpdateId";
    private static final String CHANNEL_ID = "delivery_location_tracking_public_v2";
    private static final int NOTIFICATION_ID = 4107;
    private static final String PREFS = "delivery_tracking_secure";
    private static volatile boolean running = false;
    private static volatile boolean starting = false;
    private static volatile String lastStartError = null;
    private static volatile String lastAppliedNotificationUpdateId = null;

    public static boolean isStarting() { return starting; }
    public static String getLastStartError() { return lastStartError; }
    public static String getLastAppliedNotificationUpdateId() { return lastAppliedNotificationUpdateId; }

    public static void prepareForStart() {
        running = false;
        starting = true;
        lastStartError = null;
    }

    private FusedLocationProviderClient locationClient;
    private LocationCallback locationCallback;
    private LocationManager systemLocationManager;
    private LocationListener systemLocationListener;
    private ExecutorService networkExecutor;
    private final Handler retryHandler = new Handler(Looper.getMainLooper());
    private volatile boolean retryScheduled = false;
    private static final String PENDING_LOCATIONS_KEY = "pendingLocations";
    private static final int MAX_PENDING_LOCATIONS = 30;
    private String deliveryId;
    private String apiBaseUrl;
    private String orderReference = "Active delivery";
    private String deliveryStatus = "ASSIGNED";
    private static final String TAG = "CCBDeliveryTracking";

    public static boolean isRunning() { return running; }

    @Override public void onCreate() {
        super.onCreate();
        networkExecutor = Executors.newSingleThreadExecutor();
        systemLocationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        createNotificationChannel();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopTracking();
            return START_NOT_STICKY;
        }
        if (intent != null && ACTION_UPDATE_NOTIFICATION.equals(intent.getAction())) {
            String updateId = intent.getStringExtra(EXTRA_NOTIFICATION_UPDATE_ID);
            String requestedStatus = intent.getStringExtra(EXTRA_DELIVERY_STATUS);
            Log.i(TAG, "Android service received notification update action. Running=" + running +
                ", deliveryLoaded=" + (deliveryId != null) + ", status=" + requestedStatus + ".");
            if (!running || deliveryId == null || updateId == null || updateId.trim().isEmpty()) {
                Log.w(TAG, "Ignored notification update because no active tracking session is running.");
                return START_NOT_STICKY;
            }
            String nextOrderReference = safeNotificationText(intent.getStringExtra(EXTRA_ORDER_REFERENCE), "Active delivery", 48);
            String nextDeliveryStatus = safeNotificationText(intent.getStringExtra(EXTRA_DELIVERY_STATUS), "ASSIGNED", 32);
            try {
                NotificationManager manager = getSystemService(NotificationManager.class);
                if (manager == null) throw new IllegalStateException("Notification manager is unavailable.");
                manager.notify(NOTIFICATION_ID, buildNotification(nextOrderReference, nextDeliveryStatus));
                securePreferences().edit()
                    .putString("orderReference", nextOrderReference)
                    .putString("deliveryStatus", nextDeliveryStatus)
                    .apply();
                orderReference = nextOrderReference;
                deliveryStatus = nextDeliveryStatus;
                lastAppliedNotificationUpdateId = updateId;
                Log.i(TAG, "Updated foreground notification for active delivery " + deliveryId +
                    " with status " + deliveryStatus + ".");
            } catch (Exception error) {
                Log.e(TAG, "Unable to update delivery tracking notification.", error);
            }
            return START_NOT_STICKY;
        }
        if (intent == null) {
            Log.w(TAG, "Android is recreating the tracking service without the original start intent.");
            try {
                // Promote immediately: a recreated location service must re-enter foreground
                // mode before doing encrypted-storage or location-provider work.
                startForeground(NOTIFICATION_ID, buildNotification());

                SharedPreferences prefs = securePreferences();
                deliveryId = prefs.getString("deliveryId", null);
                apiBaseUrl = prefs.getString("apiBaseUrl", null);
                orderReference = safeNotificationText(prefs.getString("orderReference", "Active delivery"), "Active delivery", 48);
                deliveryStatus = safeNotificationText(prefs.getString("deliveryStatus", "ASSIGNED"), "ASSIGNED", 32);
                if (deliveryId == null || apiBaseUrl == null || prefs.getString("token", null) == null) {
                    Log.w(TAG, "No persisted tracking session exists; the recreated service will stop.");
                    stopForeground(STOP_FOREGROUND_REMOVE);
                    stopSelf();
                    return START_NOT_STICKY;
                }
                Log.i(TAG, "Restored persisted tracking session after service recreation.");
                NotificationManager notificationManager = getSystemService(NotificationManager.class);
                notificationManager.notify(NOTIFICATION_ID, buildNotification());
                beginLocationUpdates();
                networkExecutor.execute(this::drainPendingLocations);
                return START_REDELIVER_INTENT;
            } catch (Exception error) {
                Log.e(TAG, "Unable to restore protected tracking session", error);
                stopForeground(STOP_FOREGROUND_REMOVE);
                stopSelf();
                return START_NOT_STICKY;
            }
        }
        if (ACTION_START.equals(intent.getAction())) {
            String id = intent.getStringExtra(EXTRA_DELIVERY_ID);
            String token = intent.getStringExtra(EXTRA_TOKEN);
            String base = intent.getStringExtra(EXTRA_API_BASE_URL);
            orderReference = safeNotificationText(intent.getStringExtra(EXTRA_ORDER_REFERENCE), "Active delivery", 48);
            deliveryStatus = safeNotificationText(intent.getStringExtra(EXTRA_DELIVERY_STATUS), "ASSIGNED", 32);
            if (id == null || token == null || base == null || !base.startsWith("https://")) {
                lastStartError = "A valid delivery, tracking credential, and HTTPS API URL are required.";
                starting = false;
                running = false;
                stopSelf();
                return START_NOT_STICKY;
            }
            // Promote immediately after startForegroundService(); do not perform
            // encrypted-storage work before entering foreground mode.
            try {
                startForeground(NOTIFICATION_ID, buildNotification());
            } catch (Exception error) {
                Log.e(TAG, "Unable to promote delivery tracking to a foreground service.", error);
                lastStartError = "Unable to start foreground location tracking: " + error.getMessage();
                starting = false;
                running = false;
                stopSelf();
                return START_NOT_STICKY;
            }

            deliveryId = id;
            apiBaseUrl = base.replaceAll("/+$", "");
            try {
                persistCredentials(id, token, apiBaseUrl);
            } catch (Exception error) {
                Log.e(TAG, "Unable to protect tracking credentials", error);
                lastStartError = "Unable to protect tracking credentials: " + error.getMessage();
                starting = false;
                running = false;
                stopForeground(STOP_FOREGROUND_REMOVE);
                stopSelf();
                return START_NOT_STICKY;
            }
            NotificationManager notificationManager = getSystemService(NotificationManager.class);
            notificationManager.notify(NOTIFICATION_ID, buildNotification());
            beginLocationUpdates();
            networkExecutor.execute(this::drainPendingLocations);
            // Ask Android to redeliver the original ACTION_START after process death.
            // The credentials are also persisted encrypted, so null-intent recovery remains supported.
            return START_REDELIVER_INTENT;
        }
        Log.w(TAG, "Ignoring unexpected service start action: " + intent.getAction());
        return START_NOT_STICKY;
    }

    private void beginLocationUpdates() {
        running = false;
        starting = true;
        lastStartError = null;

        boolean hasFine = ContextCompat.checkSelfPermission(this, android.Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        boolean hasCoarse = ContextCompat.checkSelfPermission(this, android.Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        if (!hasFine && !hasCoarse) {
            failStartup("Location permission has not been granted.");
            return;
        }

        int googleAvailability = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(this);
        if (googleAvailability != ConnectionResult.SUCCESS) {
            Log.w(TAG, "Google Play Services location is unavailable (status " + googleAvailability + "); using Android location providers.");
            startSystemLocationUpdates(hasFine, hasCoarse);
            return;
        }

        try {
            locationClient = LocationServices.getFusedLocationProviderClient(this);
            LocationRequest request = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 10_000L)
                .setMinUpdateIntervalMillis(5_000L)
                .setMaxUpdateDelayMillis(15_000L)
                .build();

            locationCallback = new LocationCallback() {
                @Override public void onLocationResult(LocationResult result) {
                    if (result == null || result.getLastLocation() == null) {
                        Log.w(TAG, "Fused location callback returned no location.");
                        return;
                    }

                    Location location = result.getLastLocation();
                    Log.i(TAG, "GPS fix received from Google Fused Location. Accuracy: " + location.getAccuracy() + "m");
                    sendLocation(location);
                }
            };

            locationClient.requestLocationUpdates(request, locationCallback, Looper.getMainLooper())
                .addOnSuccessListener(unused -> {
                    starting = false;
                    running = true;
                    Log.i(TAG, "Google Fused Location updates registered; waiting for first fix.");
                })
                .addOnFailureListener(error -> {
                    Log.e(TAG, "Google Fused Location subscription failed; falling back to Android LocationManager.", error);
                    removeFusedLocationUpdates();
                    startSystemLocationUpdates(hasFine, hasCoarse);
                });
        } catch (Exception error) {
            Log.e(TAG, "Google Fused Location could not be initialized; falling back to Android LocationManager.", error);
            removeFusedLocationUpdates();
            startSystemLocationUpdates(hasFine, hasCoarse);
        }
    }

    private void startSystemLocationUpdates(boolean hasFine, boolean hasCoarse) {
        if (systemLocationManager == null) {
            failStartup("Android location service is unavailable on this device.");
            return;
        }

        String provider = null;
        try {
            if (hasFine && systemLocationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                provider = LocationManager.GPS_PROVIDER;
            } else if ((hasFine || hasCoarse) && systemLocationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                provider = LocationManager.NETWORK_PROVIDER;
            }
        } catch (Exception error) {
            Log.w(TAG, "Unable to inspect Android location providers.", error);
        }

        if (provider == null) {
            failStartup("No enabled Android location provider is available. Turn on device location and try again.");
            return;
        }

        final String selectedProvider = provider;
        systemLocationListener = new LocationListener() {
            @Override public void onLocationChanged(Location location) {
                if (location == null) return;
                Log.i(TAG, "Location fix received from Android " + providerName(selectedProvider) +
                    ". Accuracy: " + location.getAccuracy() + "m");
                sendLocation(location);
            }

            @Override public void onProviderEnabled(String enabledProvider) {
                Log.i(TAG, "Android location provider enabled: " + enabledProvider);
            }

            @Override public void onProviderDisabled(String disabledProvider) {
                Log.w(TAG, "Android location provider disabled: " + disabledProvider);
            }

            @Override public void onStatusChanged(String changedProvider, int status, android.os.Bundle extras) {
                // Deprecated on newer Android versions; retained for API 23 compatibility.
            }
        };

        try {
            systemLocationManager.requestLocationUpdates(provider, 10_000L, 0f, systemLocationListener, Looper.getMainLooper());
            starting = false;
            running = true;
            Log.i(TAG, "Android LocationManager updates registered using " + provider + "; waiting for first fix.");
        } catch (SecurityException error) {
            failStartup("Android location permission was not granted: " + error.getMessage());
        } catch (IllegalArgumentException error) {
            failStartup("Android location provider is unavailable: " + error.getMessage());
        } catch (Exception error) {
            failStartup("Unable to register Android location updates: " + error.getMessage());
        }
    }

    private String providerName(String provider) {
        return LocationManager.GPS_PROVIDER.equals(provider) ? "GPS_PROVIDER" : "NETWORK_PROVIDER";
    }

    private void removeFusedLocationUpdates() {
        if (locationClient != null && locationCallback != null) {
            try {
                locationClient.removeLocationUpdates(locationCallback);
            } catch (Exception error) {
                Log.w(TAG, "Unable to remove Google Fused Location updates.", error);
            }
        }
        locationCallback = null;
        locationClient = null;
    }

    private void removeSystemLocationUpdates() {
        if (systemLocationManager != null && systemLocationListener != null) {
            try {
                systemLocationManager.removeUpdates(systemLocationListener);
            } catch (Exception error) {
                Log.w(TAG, "Unable to remove Android LocationManager updates.", error);
            }
        }
        systemLocationListener = null;
    }

    private void failStartup(String message) {
        lastStartError = message != null && !message.trim().isEmpty()
            ? message
            : "Unable to start GPS location updates.";
        starting = false;
        running = false;
        Log.e(TAG, "GPS startup failed: " + lastStartError);
        stopTracking();
    }

    private void sendLocation(Location location) {
        if (networkExecutor == null || networkExecutor.isShutdown()) return;
        try {
            JSONObject body = new JSONObject();
            body.put("latitude", location.getLatitude());
            body.put("longitude", location.getLongitude());
            body.put("accuracyM", (double) location.getAccuracy());
            body.put("heading", location.hasBearing() ? (double) location.getBearing() : JSONObject.NULL);
            body.put("speedMps", location.hasSpeed() ? (double) location.getSpeed() : JSONObject.NULL);
            body.put("recordedAt", new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", java.util.Locale.US)
                .format(new java.util.Date(location.getTime())));
            JSONObject queued = new JSONObject();
            queued.put("payload", body);
            queued.put("recordedAtMs", location.getTime());
            queued.put("attempts", 0);
            queued.put("nextAttemptAtMs", 0);
            networkExecutor.execute(() -> {
                try {
                    SharedPreferences prefs = securePreferences();
                    String storedDelivery = prefs.getString("deliveryId", null);
                    if (storedDelivery == null || !storedDelivery.equals(deliveryId) ||
                        prefs.getString("token", null) == null || prefs.getString("apiBaseUrl", null) == null) {
                        stopTracking();
                        return;
                    }
                    JSONArray queue = readPendingQueue(prefs);
                    if (queue.length() >= MAX_PENDING_LOCATIONS) {
                        queue.remove(0);
                        Log.w(TAG, "GPS upload queue is full; discarded its oldest location to retain recent fixes.");
                    }
                    queue.put(queued);
                    savePendingQueue(prefs, queue);
                    drainPendingLocations();
                } catch (Exception error) {
                    Log.e(TAG, "Unable to persist pending GPS location.", error);
                }
            });
        } catch (Exception error) {
            Log.e(TAG, "Unable to prepare GPS location payload.", error);
        }
    }

    /** All queue access and network requests run on the single-threaded network executor. */
    private void drainPendingLocations() {
        if (networkExecutor == null || networkExecutor.isShutdown()) return;
        try {
            SharedPreferences prefs = securePreferences();
            String token = prefs.getString("token", null);
            String storedDelivery = prefs.getString("deliveryId", null);
            String base = prefs.getString("apiBaseUrl", null);
            if (token == null || storedDelivery == null || base == null || !storedDelivery.equals(deliveryId)) {
                stopTracking();
                return;
            }

            JSONArray queue = readPendingQueue(prefs);
            while (queue.length() > 0) {
                JSONObject item = queue.getJSONObject(0);
                long recordedAtMs = item.optLong("recordedAtMs", 0);
                if (recordedAtMs <= 0 || LocationUploadPolicy.isExpired(recordedAtMs, System.currentTimeMillis())) {
                    queue.remove(0);
                    savePendingQueue(prefs, queue);
                    Log.w(TAG, "Discarded an expired GPS location from the upload queue.");
                    continue;
                }

                long nextAttemptAtMs = item.optLong("nextAttemptAtMs", 0);
                long waitMs = nextAttemptAtMs - System.currentTimeMillis();
                if (waitMs > 0) {
                    scheduleQueueRetry(waitMs);
                    return;
                }

                HttpURLConnection connection = null;
                try {
                    URL url = new URL(base + "/api/v1/deliveries/" + deliveryId + "/location");
                    connection = (HttpURLConnection) url.openConnection();
                    connection.setRequestMethod("POST");
                    connection.setConnectTimeout(12_000);
                    connection.setReadTimeout(12_000);
                    connection.setDoOutput(true);
                    connection.setRequestProperty("Content-Type", "application/json");
                    connection.setRequestProperty("Accept", "application/json");
                    connection.setRequestProperty("X-Delivery-Tracking-Token", token);
                    byte[] payload = item.getJSONObject("payload").toString().getBytes(StandardCharsets.UTF_8);
                    try (OutputStream output = connection.getOutputStream()) { output.write(payload); }

                    int status = connection.getResponseCode();
                    if (status >= 200 && status < 300) {
                        queue.remove(0);
                        savePendingQueue(prefs, queue);
                        Log.i(TAG, "GPS location successfully uploaded. HTTP " + status +
                            (status == 201 ? " (accepted or safely deduplicated)" : ""));
                        continue;
                    }
                    if (LocationUploadPolicy.shouldStopTracking(status)) {
                        String errorBody = readErrorBody(connection, token);
                        Log.w(TAG, "Tracking credential or delivery was rejected; stopping location service. HTTP " +
                            status + ", host=" + connection.getURL().getHost() + ", response=" + errorBody);
                        stopTracking();
                        return;
                    }
                    if (LocationUploadPolicy.shouldRetryHttpStatus(status)) {
                        scheduleHeadRetry(item, queue, prefs, "HTTP " + status);
                        return;
                    }

                    queue.remove(0);
                    savePendingQueue(prefs, queue);
                    Log.w(TAG, "Discarded GPS location rejected with non-retryable HTTP " + status + ".");
                } catch (Exception error) {
                    scheduleHeadRetry(item, queue, prefs, error.getClass().getSimpleName() + ": " + error.getMessage());
                    return;
                } finally {
                    if (connection != null) connection.disconnect();
                }
            }
        } catch (Exception error) {
            Log.e(TAG, "Unable to drain persisted GPS upload queue.", error);
            scheduleQueueRetry(LocationUploadPolicy.INITIAL_RETRY_MS);
        }
    }

    /** Reads a bounded error response for diagnostics without ever logging the tracking token. */
    private String readErrorBody(HttpURLConnection connection, String token) {
        InputStream stream = null;
        try {
            stream = connection.getErrorStream();
            if (stream == null) return "<empty error body>";

            ByteArrayOutputStream output = new ByteArrayOutputStream();
            byte[] buffer = new byte[512];
            int total = 0;
            int count;
            while (total < 2048 && (count = stream.read(buffer, 0, Math.min(buffer.length, 2048 - total))) != -1) {
                output.write(buffer, 0, count);
                total += count;
            }

            String body = new String(output.toByteArray(), StandardCharsets.UTF_8)
                .replace(token, "[REDACTED]")
                .replaceAll("[\\r\\n\\t]+", " ")
                .trim();
            if (total >= 2048) body += " [truncated]";
            return body.isEmpty() ? "<empty error body>" : body;
        } catch (Exception error) {
            return "<unable to read error body: " + error.getClass().getSimpleName() + ">";
        } finally {
            if (stream != null) {
                try { stream.close(); } catch (Exception ignored) {}
            }
        }
    }

    private JSONArray readPendingQueue(SharedPreferences prefs) {
        String stored = prefs.getString(PENDING_LOCATIONS_KEY, "[]");
        try {
            return new JSONArray(stored);
        } catch (Exception error) {
            Log.e(TAG, "Pending GPS upload queue was unreadable; resetting it.", error);
            prefs.edit().remove(PENDING_LOCATIONS_KEY).apply();
            return new JSONArray();
        }
    }

    private void savePendingQueue(SharedPreferences prefs, JSONArray queue) {
        prefs.edit().putString(PENDING_LOCATIONS_KEY, queue.toString()).apply();
    }

    private void scheduleHeadRetry(JSONObject item, JSONArray queue, SharedPreferences prefs, String reason) {
        try {
            int attempts = item.optInt("attempts", 0) + 1;
            long delayMs = LocationUploadPolicy.retryDelayMs(attempts);
            item.put("attempts", attempts);
            item.put("nextAttemptAtMs", System.currentTimeMillis() + delayMs);
            queue.put(0, item);
            savePendingQueue(prefs, queue);
            Log.w(TAG, "GPS upload failed (" + reason + "); retry " + attempts + " scheduled in " + delayMs + "ms.");
            scheduleQueueRetry(delayMs);
        } catch (Exception error) {
            Log.e(TAG, "Unable to schedule GPS upload retry.", error);
            scheduleQueueRetry(LocationUploadPolicy.INITIAL_RETRY_MS);
        }
    }

    private void scheduleQueueRetry(long delayMs) {
        if (retryScheduled || retryHandler == null) return;
        retryScheduled = true;
        retryHandler.postDelayed(() -> {
            retryScheduled = false;
            if (networkExecutor != null && !networkExecutor.isShutdown()) {
                networkExecutor.execute(this::drainPendingLocations);
            }
        }, Math.max(1L, delayMs));
    }

    private void stopTracking() {
        starting = false;
        running = false;
        removeFusedLocationUpdates();
        removeSystemLocationUpdates();
        clearCredentials();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE);
        else stopForeground(true);
        stopSelf();
    }

    private Notification buildNotification() {
        return buildNotification(orderReference, deliveryStatus);
    }

    private Notification buildNotification(String reference, String status) {
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent pending = launch == null ? null : PendingIntent.getActivity(
            this, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(com.clickclickbuy.driver.R.mipmap.ic_launcher)
            .setContentTitle("ClickClickBuy · Order " + reference)
            .setContentText(statusLabel(status) + " · Live location sharing is active.")
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(pending)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build();
    }

    private String safeNotificationText(String value, String fallback, int maxLength) {
        if (value == null) return fallback;
        String cleaned = value.replaceAll("[\\r\\n\\t\\p{Cntrl}]", " ").replaceAll("\\s+", " ").trim();
        if (cleaned.isEmpty()) return fallback;
        return cleaned.length() > maxLength ? cleaned.substring(0, maxLength).trim() : cleaned;
    }

    private String statusLabel(String status) {
        if (status == null) return "Delivery in progress";
        switch (status.toUpperCase(java.util.Locale.US)) {
            case "ASSIGNED": return "Assignment accepted";
            case "PICKED_UP": return "Package picked up";
            case "IN_TRANSIT": return "On the way";
            case "OUT_FOR_DELIVERY": return "Arrived at destination";
            default: return "Delivery in progress";
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Delivery location", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Visible while location is shared for an active delivery.");
            channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            NotificationManager manager = getSystemService(NotificationManager.class);
            manager.createNotificationChannel(channel);
        }
    }

    private SharedPreferences securePreferences() throws Exception {
        MasterKey key = new MasterKey.Builder(this).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build();
        return EncryptedSharedPreferences.create(this, PREFS, key,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM);
    }

    private void persistCredentials(String id, String token, String base) throws Exception {
        SharedPreferences prefs = securePreferences();
        String previousDeliveryId = prefs.getString("deliveryId", null);
        SharedPreferences.Editor editor = prefs.edit()
            .putString("deliveryId", id)
            .putString("token", token)
            .putString("apiBaseUrl", base)
            .putString("orderReference", orderReference)
            .putString("deliveryStatus", deliveryStatus);
        if (previousDeliveryId != null && !previousDeliveryId.equals(id)) {
            editor.remove(PENDING_LOCATIONS_KEY);
            Log.i(TAG, "Cleared pending GPS locations because tracking switched to a different delivery.");
        }
        editor.apply();
    }

    private void clearCredentials() {
        try { securePreferences().edit().clear().apply(); }
        catch (Exception error) { Log.e(TAG, "Unable to clear tracking credentials", error); }
    }

    @Override public void onDestroy() {
        starting = false;
        running = false;
        removeFusedLocationUpdates();
        removeSystemLocationUpdates();
        retryHandler.removeCallbacksAndMessages(null);
        retryScheduled = false;
        if (networkExecutor != null) networkExecutor.shutdownNow();
        super.onDestroy();
    }

    @Nullable @Override public IBinder onBind(Intent intent) { return null; }
}
