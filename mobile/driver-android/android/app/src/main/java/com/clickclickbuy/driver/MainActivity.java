package com.clickclickbuy.driver;

import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

import java.util.HashMap;
import java.util.Map;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(DeliveryTrackingPlugin.class);
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void load() {
        super.load();

        if (bridge == null || bridge.getServerUrl() == null) {
            return;
        }

        String serverUrl = bridge.getServerUrl();
        String host = Uri.parse(serverUrl).getHost();

        // Apply the ngrok interstitial bypass only to temporary ngrok workspaces.
        if (host == null ||
            !(host.endsWith(".ngrok-free.dev") ||
              host.endsWith(".ngrok.io"))) {
            return;
        }

        WebView webView = bridge.getWebView();

        // ngrok's free-tier browser warning must be bypassed on the initial
        // top-level WebView request. A custom User-Agent alone is not reliable.
        Map<String, String> requestHeaders = new HashMap<>();
        requestHeaders.put("ngrok-skip-browser-warning", "true");
        webView.loadUrl(serverUrl, requestHeaders);
    }
}
