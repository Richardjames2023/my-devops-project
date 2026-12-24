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
import org.json.JSONObject;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class DeliveryLocationService extends Service {
    public static final String ACTION_START = "com.clickclickbuy.driver.TRACKING_START";
    public static final String ACTION_STOP = "com.clickclickbuy.driver.TRACKING_STOP";
    public static final String EXTRA_DELIVERY_ID = "deliveryId";
    public static final String EXTRA_TOKEN = "trackingToken";
    public static final String EXTRA_API_BASE_URL = "apiBaseUrl";
    private static final String CHANNEL_ID = "delivery_location_tracking";
    private static final int NOTIFICATION_ID = 4107;
    private static final String PREFS = "delivery_tracking_secure";
    private static volatile boolean running = false;
    private static volatile boolean starting = false;
    private static volatile String lastStartError = null;

    public static boolean isStarting() { return starting; }
    public static String getLastStartError() { return lastStartError; }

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
    private String deliveryId;
    private String apiBaseUrl;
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
        if (intent == null) {
            Log.w(TAG, "Android is recreating the tracking service without the original start intent.");
            try {
                // Promote immediately: a recreated location service must re-enter foreground
                // mode before doing encrypted-storage or location-provider work.
                startForeground(NOTIFICATION_ID, buildNotification());

                SharedPreferences prefs = securePreferences();
                deliveryId = prefs.getString("deliveryId", null);
                apiBaseUrl = prefs.getString("apiBaseUrl", null);
                if (deliveryId == null || apiBaseUrl == null || prefs.getString("token", null) == null) {
                    Log.w(TAG, "No persisted tracking session exists; the recreated service will stop.");
                    stopForeground(STOP_FOREGROUND_REMOVE);
                    stopSelf();
                    return START_NOT_STICKY;
                }
                Log.i(TAG, "Restored persisted tracking session after service recreation.");
                beginLocationUpdates();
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
            if (id == null || token == null || base == null || !base.startsWith("https://")) {
                lastStartError = "A valid delivery, tracking credential, and HTTPS API URL are required.";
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
                stopSelf();
                return START_NOT_STICKY;
            }
            startForeground(NOTIFICATION_ID, buildNotification());
            beginLocationUpdates();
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
        networkExecutor.execute(() -> {
            HttpURLConnection connection = null;
            try {
                SharedPreferences prefs = securePreferences();
                String token = prefs.getString("token", null);
                String storedDelivery = prefs.getString("deliveryId", null);
                String base = prefs.getString("apiBaseUrl", null);
                if (token == null || storedDelivery == null || base == null || !storedDelivery.equals(deliveryId)) {
                    stopTracking();
                    return;
                }
                URL url = new URL(base + "/api/v1/deliveries/" + deliveryId + "/location");
                connection = (HttpURLConnection) url.openConnection();
                connection.setRequestMethod("POST");
                connection.setConnectTimeout(12_000);
                connection.setReadTimeout(12_000);
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json");
                connection.setRequestProperty("Accept", "application/json");
                connection.setRequestProperty("X-Delivery-Tracking-Token", token);
                JSONObject body = new JSONObject();
                body.put("latitude", location.getLatitude());
                body.put("longitude", location.getLongitude());
                body.put("accuracyM", (double) location.getAccuracy());
                body.put("heading", location.hasBearing() ? (double) location.getBearing() : JSONObject.NULL);
                body.put("speedMps", location.hasSpeed() ? (double) location.getSpeed() : JSONObject.NULL);
                body.put("recordedAt", new java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSXXX", java.util.Locale.US)
                    .format(new java.util.Date(location.getTime())));
                byte[] payload = body.toString().getBytes(StandardCharsets.UTF_8);
                try (OutputStream output = connection.getOutputStream()) { output.write(payload); }
                int status = connection.getResponseCode();
                if (status >= 200 && status < 300) {
                    Log.i(TAG, "GPS location successfully uploaded. HTTP " + status);
                }
                if (status == 401 || status == 404 || status == 409) {
                    Log.w(TAG, "Tracking credential or delivery is no longer valid; stopping location service (" + status + ")");
                    stopTracking();
                } else if (status < 200 || status >= 300) {
                    Log.w(TAG, "Location update was not accepted (" + status + ")");
                }
            } catch (Exception error) {
                // Temporary network failures are retried on the next location fix.
                Log.w(TAG, "Unable to upload location; will retry on next fix", error);
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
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
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent pending = launch == null ? null : PendingIntent.getActivity(
            this, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(com.clickclickbuy.driver.R.mipmap.ic_launcher)
            .setContentTitle("ClickClickBuy delivery tracking")
            .setContentText("Your location is being shared for the active delivery.")
            .setOngoing(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setContentIntent(pending)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build();
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_ID, "Delivery location", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Visible while location is shared for an active delivery.");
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
        securePreferences().edit().putString("deliveryId", id).putString("token", token).putString("apiBaseUrl", base).apply();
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
        if (networkExecutor != null) networkExecutor.shutdownNow();
        super.onDestroy();
    }

    @Nullable @Override public IBinder onBind(Intent intent) { return null; }
}
