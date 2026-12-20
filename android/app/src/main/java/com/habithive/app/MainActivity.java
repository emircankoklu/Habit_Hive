package com.habithive.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AndroidScreenTimePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
