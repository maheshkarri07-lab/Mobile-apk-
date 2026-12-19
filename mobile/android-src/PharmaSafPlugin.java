package com.pharmamitra.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PharmaSafPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
