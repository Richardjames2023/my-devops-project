package com.clickclickbuy.driver;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(DeliveryTrackingPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
