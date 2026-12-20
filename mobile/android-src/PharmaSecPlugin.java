package com.pharmamitra.app;

import android.content.SharedPreferences;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Native lock: BiometricPrompt (fingerprint, STRONG or WEAK), encrypted flag storage
 * (EncryptedSharedPreferences, key kept in the Android Keystore) and an app-resume event.
 */
@CapacitorPlugin(name = "PharmaSec")
public class PharmaSecPlugin extends Plugin {
    private static final int AUTH = BiometricManager.Authenticators.BIOMETRIC_STRONG
            | BiometricManager.Authenticators.BIOMETRIC_WEAK;
    private long pausedAt = 0;

    private SharedPreferences prefs() throws Exception {
        MasterKey key = new MasterKey.Builder(getContext())
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .build();
        return EncryptedSharedPreferences.create(
                getContext(), "pm_sec", key,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM);
    }

    @PluginMethod
    public void getFlag(PluginCall call) {
        try {
            String k = call.getString("key");
            JSObject o = new JSObject();
            o.put("value", prefs().getString(k, null));
            call.resolve(o);
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void setFlag(PluginCall call) {
        try {
            prefs().edit().putString(call.getString("key"), call.getString("value")).apply();
            call.resolve();
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void clearFlag(PluginCall call) {
        try {
            prefs().edit().remove(call.getString("key")).apply();
            call.resolve();
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void available(PluginCall call) {
        int r = BiometricManager.from(getContext()).canAuthenticate(AUTH);
        JSObject o = new JSObject();
        o.put("ok", r == BiometricManager.BIOMETRIC_SUCCESS);
        o.put("code", r);
        call.resolve(o);
    }

    @PluginMethod
    public void authenticate(final PluginCall call) {
        final FragmentActivity a = getActivity();
        if (a == null) {
            call.reject("no activity");
            return;
        }
        final String title = call.getString("title", "PHARMAMITRA");
        final String sub = call.getString("subtitle", "Touch the fingerprint sensor");
        a.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    BiometricPrompt bp = new BiometricPrompt(a, ContextCompat.getMainExecutor(a),
                            new BiometricPrompt.AuthenticationCallback() {
                                @Override
                                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                                    JSObject o = new JSObject();
                                    o.put("ok", true);
                                    call.resolve(o);
                                }

                                @Override
                                public void onAuthenticationError(int code, CharSequence msg) {
                                    // Always resolve (never hang): cancel, lockout, no sensor, etc.
                                    JSObject o = new JSObject();
                                    o.put("ok", false);
                                    o.put("code", code);
                                    o.put("msg", String.valueOf(msg));
                                    call.resolve(o);
                                }
                            });
                    BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                            .setTitle(title)
                            .setSubtitle(sub)
                            .setAllowedAuthenticators(AUTH)
                            .setNegativeButtonText("Use password")
                            .build();
                    bp.authenticate(info);
                } catch (Exception e) {
                    JSObject o = new JSObject();
                    o.put("ok", false);
                    o.put("msg", String.valueOf(e.getMessage()));
                    call.resolve(o);
                }
            }
        });
    }

    @Override
    protected void handleOnPause() {
        pausedAt = System.currentTimeMillis();
    }

    @Override
    protected void handleOnResume() {
        if (pausedAt > 0) {
            JSObject o = new JSObject();
            o.put("away", System.currentTimeMillis() - pausedAt);
            pausedAt = 0;
            notifyListeners("appResumed", o);
        }
    }
}
