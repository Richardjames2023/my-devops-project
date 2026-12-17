package com.clickclickbuy.driver;

import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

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

        // Apply the ngrok bypass only to temporary ngrok workspaces.
        if (host == null ||
            !(host.endsWith(".ngrok-free.dev") ||
              host.endsWith(".ngrok.io"))) {
            return;
        }

        WebView webView = bridge.getWebView();

        // ngrok accepts a non-browser User-Agent to bypass its interstitial.
        webView.getSettings().setUserAgentString(
            "ClickClickBuyDriver/1.0"
        );

        // Reload the workspace with the new User-Agent.
        webView.loadUrl(serverUrl);
    }
}
