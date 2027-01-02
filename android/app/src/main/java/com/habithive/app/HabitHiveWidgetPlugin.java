package com.habithive.app;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "HabitHiveWidget")
public class HabitHiveWidgetPlugin extends Plugin {
    @PluginMethod
    public void update(PluginCall call) {
        Context context = getContext();
        SharedPreferences prefs = context.getSharedPreferences("HabitHiveWidget", Context.MODE_PRIVATE);
        prefs.edit()
            .putString("streak", call.getString("streak", "0"))
            .putString("calories", call.getString("calories", "0 / 2.000 kcal"))
            .putString("water", call.getString("water", "0 / 8 bardak"))
            .putString("steps", call.getString("steps", "0 / 8.000 adım"))
            .putString("meals", call.getString("meals", "0 / 3 öğün"))
            .apply();
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, HabitHiveWidgetProvider.class));
        if (ids.length > 0) {
            new HabitHiveWidgetProvider().onUpdate(context, manager, ids);
        }
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }
}
