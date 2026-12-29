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

        // Keep the WebView in mobile-viewport mode. The app must use the device
        // CSS viewport rather than a desktop-style layout viewport.
        android.webkit.WebSettings webSettings = webView.getSettings();
        webSettings.setUseWideViewPort(true);
        webSettings.setLoadWithOverviewMode(false);
        webSettings.setTextZoom(100);
        webSettings.setSupportZoom(false);
        webSettings.setBuiltInZoomControls(false);
        webSettings.setDisplayZoomControls(false);

        // ngrok's free-tier warning also affects WebView subresource requests.
        // Set a non-browser User-Agent on the WebView itself so JavaScript,
        // CSS, fonts, and other resources inherit it, not just the first page.
        webView.getSettings().setUserAgentString("ClickClickBuyDriver/1.0");

        // Keep the explicit bypass header on the top-level navigation as well.
        Map<String, String> requestHeaders = new HashMap<>();
        requestHeaders.put("ngrok-skip-browser-warning", "true");
        webView.loadUrl(serverUrl, requestHeaders);
    }
}
