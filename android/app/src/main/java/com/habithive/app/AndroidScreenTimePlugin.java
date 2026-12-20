package com.habithive.app;

import android.app.AppOpsManager;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.provider.Settings;
import android.os.Process;
import java.util.Calendar;
import java.util.List;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AndroidScreenTime")
public class AndroidScreenTimePlugin extends Plugin {
    private static final long MAX_DAILY_MILLIS = 23L * 60L * 60L * 1000L;

    @PluginMethod
    public void checkUsageAccess(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", hasUsageAccess());
        call.resolve(result);
    }

    @PluginMethod
    public void requestUsageAccess(PluginCall call) {
        if (hasUsageAccess()) {
            resolvePermission(call);
            return;
        }

        Intent intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS);
        startActivityForResult(call, intent, "onUsageAccessSettingsResult");
    }

    @ActivityCallback
    private void onUsageAccessSettingsResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }
        resolvePermission(call);
    }

    @PluginMethod
    public void getTodayScreenTime(PluginCall call) {
        if (!hasUsageAccess()) {
            call.reject("Android kullanım erişimi izni verilmedi.");
            return;
        }

        UsageStatsManager usageStatsManager =
            (UsageStatsManager) getContext().getSystemService(Context.USAGE_STATS_SERVICE);
        if (usageStatsManager == null) {
            call.reject("Android kullanım verisi okunamadı.");
            return;
        }

        Calendar startOfDay = Calendar.getInstance();
        startOfDay.set(Calendar.HOUR_OF_DAY, 0);
        startOfDay.set(Calendar.MINUTE, 0);
        startOfDay.set(Calendar.SECOND, 0);
        startOfDay.set(Calendar.MILLISECOND, 0);

        List<UsageStats> usageStats = usageStatsManager.queryUsageStats(
            UsageStatsManager.INTERVAL_DAILY,
            startOfDay.getTimeInMillis(),
            System.currentTimeMillis()
        );
        if (usageStats == null) {
            call.reject("Android kullanım verisi alınamadı.");
            return;
        }

        long totalMillis = 0L;
        for (UsageStats appUsage : usageStats) {
            totalMillis = Math.min(
                MAX_DAILY_MILLIS,
                totalMillis + Math.max(0L, appUsage.getTotalTimeInForeground())
            );
        }

        JSObject result = new JSObject();
        result.put("minutes", totalMillis / 60_000L);
        call.resolve(result);
    }

    private boolean hasUsageAccess() {
        AppOpsManager appOpsManager =
            (AppOpsManager) getContext().getSystemService(Context.APP_OPS_SERVICE);
        if (appOpsManager == null) {
            return false;
        }

        int mode = appOpsManager.checkOpNoThrow(
            AppOpsManager.OPSTR_GET_USAGE_STATS,
            Process.myUid(),
            getContext().getPackageName()
        );
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    private void resolvePermission(PluginCall call) {
        JSObject result = new JSObject();
        result.put("granted", hasUsageAccess());
        call.resolve(result);
    }
}
