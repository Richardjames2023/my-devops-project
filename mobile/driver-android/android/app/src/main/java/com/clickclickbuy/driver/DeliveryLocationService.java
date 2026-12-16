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

    private FusedLocationProviderClient locationClient;
    private LocationCallback locationCallback;
    private ExecutorService networkExecutor;
    private String deliveryId;
    private String apiBaseUrl;
    private static final String TAG = "CCBDeliveryTracking";

    public static boolean isRunning() { return running; }

    @Override public void onCreate() {
        super.onCreate();
        locationClient = LocationServices.getFusedLocationProviderClient(this);
        networkExecutor = Executors.newSingleThreadExecutor();
        createNotificationChannel();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopTracking();
            return START_NOT_STICKY;
        }
        if (intent == null) {
            try {
                SharedPreferences prefs = securePreferences();
                deliveryId = prefs.getString("deliveryId", null);
                apiBaseUrl = prefs.getString("apiBaseUrl", null);
                if (deliveryId == null || apiBaseUrl == null || prefs.getString("token", null) == null) {
                    stopSelf();
                    return START_NOT_STICKY;
                }
                startForeground(NOTIFICATION_ID, buildNotification());
                beginLocationUpdates();
                return START_STICKY;
            } catch (Exception error) {
                Log.e(TAG, "Unable to restore protected tracking session", error);
                stopSelf();
                return START_NOT_STICKY;
            }
        }
        if (ACTION_START.equals(intent.getAction())) {
            String id = intent.getStringExtra(EXTRA_DELIVERY_ID);
            String token = intent.getStringExtra(EXTRA_TOKEN);
            String base = intent.getStringExtra(EXTRA_API_BASE_URL);
            if (id == null || token == null || base == null || !base.startsWith("https://")) {
                stopSelf();
                return START_NOT_STICKY;
            }
            deliveryId = id;
            apiBaseUrl = base.replaceAll("/+$", "");
            try {
                persistCredentials(id, token, apiBaseUrl);
            } catch (Exception error) {
                Log.e(TAG, "Unable to protect tracking credentials", error);
                stopSelf();
                return START_NOT_STICKY;
            }
            startForeground(NOTIFICATION_ID, buildNotification());
            beginLocationUpdates();
        }
        return START_STICKY;
    }

    private void beginLocationUpdates() {
        if (ContextCompat.checkSelfPermission(this, android.Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED &&
            ContextCompat.checkSelfPermission(this, android.Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            stopTracking();
            return;
        }
        LocationRequest request = new LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 10_000L)
            .setMinUpdateIntervalMillis(5_000L)
            .setMaxUpdateDelayMillis(15_000L)
            .build();
        locationCallback = new LocationCallback() {
            @Override public void onLocationResult(LocationResult result) {
                if (result == null || result.getLastLocation() == null) return;
                sendLocation(result.getLastLocation());
            }
        };
        locationClient.requestLocationUpdates(request, locationCallback, Looper.getMainLooper())
            .addOnFailureListener(error -> {
                Log.e(TAG, "Location updates could not start", error);
                stopTracking();
            });
        running = true;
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
        running = false;
        if (locationClient != null && locationCallback != null) locationClient.removeLocationUpdates(locationCallback);
        locationCallback = null;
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
        running = false;
        if (locationClient != null && locationCallback != null) locationClient.removeLocationUpdates(locationCallback);
        if (networkExecutor != null) networkExecutor.shutdownNow();
        super.onDestroy();
    }

    @Nullable @Override public IBinder onBind(Intent intent) { return null; }
}
