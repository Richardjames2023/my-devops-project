package com.clickclickbuy.driver;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "DeliveryTracking",
    permissions = {
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION })
    }
)
public class DeliveryTrackingPlugin extends Plugin {
    private static final String TAG = "CCBDeliveryTracking";
    @PluginMethod
    public void start(PluginCall call) {
        String deliveryId = call.getString("deliveryId");
        String token = call.getString("token");
        String apiBaseUrl = call.getString("apiBaseUrl");
        String orderReference = call.getString("orderReference", "Active delivery");
        String deliveryStatus = call.getString("deliveryStatus", "ASSIGNED");
        if (deliveryId == null || token == null || apiBaseUrl == null ||
            !deliveryId.matches("(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$") ||
            !apiBaseUrl.startsWith("https://")) {
            call.reject("A valid delivery, tracking credential, and HTTPS API URL are required.");
            return;
        }
        if (getPermissionState("location") != com.getcapacitor.PermissionState.GRANTED) {
            requestPermissionForAlias("location", call, "locationPermissionResult");
            return;
        }
        startService(call, deliveryId, token, apiBaseUrl, orderReference, deliveryStatus);
    }

    @PermissionCallback
    private void locationPermissionResult(PluginCall call) {
        if (getPermissionState("location") != com.getcapacitor.PermissionState.GRANTED) {
            call.reject("Location permission is required to track an active delivery.");
            return;
        }
        startService(call, call.getString("deliveryId"), call.getString("token"), call.getString("apiBaseUrl"),
            call.getString("orderReference", "Active delivery"), call.getString("deliveryStatus", "ASSIGNED"));
    }

    private void startService(PluginCall call, String deliveryId, String token, String apiBaseUrl, String orderReference, String deliveryStatus) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
            ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED &&
            ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            call.reject("Location permission has not been granted.");
            return;
        }
        Intent intent = new Intent(getContext(), DeliveryLocationService.class);
        intent.setAction(DeliveryLocationService.ACTION_START);
        intent.putExtra(DeliveryLocationService.EXTRA_DELIVERY_ID, deliveryId);
        intent.putExtra(DeliveryLocationService.EXTRA_TOKEN, token);
        intent.putExtra(DeliveryLocationService.EXTRA_API_BASE_URL, apiBaseUrl);
        intent.putExtra(DeliveryLocationService.EXTRA_ORDER_REFERENCE, orderReference);
        intent.putExtra(DeliveryLocationService.EXTRA_DELIVERY_STATUS, deliveryStatus);
        try {
            DeliveryLocationService.prepareForStart();
            ContextCompat.startForegroundService(getContext(), intent);
            waitForLocationSubscription(call, 0);
        } catch (Exception error) {
            call.reject("Unable to start background delivery tracking.", error);
        }
    }

    private void waitForLocationSubscription(PluginCall call, int attempt) {
        if (call.isReleased()) return;

        if (DeliveryLocationService.isRunning()) {
            JSObject result = new JSObject();
            result.put("started", true);
            result.put("locationUpdatesRegistered", true);
            call.resolve(result);
            return;
        }

        String startError = DeliveryLocationService.getLastStartError();
        if (startError != null && !startError.isEmpty()) {
            call.reject("GPS tracking could not start: " + startError);
            return;
        }

        if (!DeliveryLocationService.isStarting() || attempt >= 100) {
            call.reject("GPS tracking service did not confirm location updates within 10 seconds.");
            return;
        }

        new Handler(Looper.getMainLooper()).postDelayed(
            () -> waitForLocationSubscription(call, attempt + 1),
            100
        );
    }

    @PluginMethod
    public void updateNotification(PluginCall call) {
        String orderReference = call.getString("orderReference", "Active delivery");
        String deliveryStatus = call.getString("deliveryStatus", "ASSIGNED");
        Log.i(TAG, "Notification update requested by JavaScript. Running=" +
            DeliveryLocationService.isRunning() + ", status=" + deliveryStatus + ".");
        if (!DeliveryLocationService.isRunning()) {
            Log.w(TAG, "Rejected notification update because the GPS service is not running.");
            call.reject("There is no active GPS tracking session to update.");
            return;
        }
        String updateId = java.util.UUID.randomUUID().toString();
        Intent intent = new Intent(getContext(), DeliveryLocationService.class);
        intent.setAction(DeliveryLocationService.ACTION_UPDATE_NOTIFICATION);
        intent.putExtra(DeliveryLocationService.EXTRA_ORDER_REFERENCE, orderReference);
        intent.putExtra(DeliveryLocationService.EXTRA_DELIVERY_STATUS, deliveryStatus);
        intent.putExtra(DeliveryLocationService.EXTRA_NOTIFICATION_UPDATE_ID, updateId);
        try {
            getContext().startService(intent);
            Log.i(TAG, "Dispatched notification update to Android service. Status=" + deliveryStatus + ".");
            waitForNotificationUpdate(call, updateId, 0);
        } catch (Exception error) {
            Log.e(TAG, "Unable to dispatch the delivery notification update.", error);
            call.reject("Unable to dispatch the delivery notification update.", error);
        }
    }

    private void waitForNotificationUpdate(PluginCall call, String updateId, int attempt) {
        if (call.isReleased()) return;
        if (updateId.equals(DeliveryLocationService.getLastAppliedNotificationUpdateId())) {
            JSObject result = new JSObject();
            result.put("updated", true);
            call.resolve(result);
            return;
        }
        if (!DeliveryLocationService.isRunning() || attempt >= 30) {
            Log.e(TAG, "Notification update was not confirmed after " + attempt +
                " checks. Running=" + DeliveryLocationService.isRunning() + ".");
            call.reject("Android did not confirm that the delivery notification was updated.");
            return;
        }
        new Handler(Looper.getMainLooper()).postDelayed(
            () -> waitForNotificationUpdate(call, updateId, attempt + 1),
            100
        );
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Intent intent = new Intent(getContext(), DeliveryLocationService.class);
        intent.setAction(DeliveryLocationService.ACTION_STOP);
        getContext().startService(intent);
        JSObject result = new JSObject();
        result.put("stopped", true);
        call.resolve(result);
    }

    @PluginMethod
    public void isRunning(PluginCall call) {
        JSObject result = new JSObject();
        result.put("running", DeliveryLocationService.isRunning());
        call.resolve(result);
    }
}
