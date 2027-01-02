package com.habithive.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

public class HabitHiveWidgetProvider extends AppWidgetProvider {
    private static final String PREFS = "HabitHiveWidget";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        for (int appWidgetId : appWidgetIds) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.habithive_widget);
            views.setTextViewText(R.id.widget_streak, prefs.getString("streak", "0"));
            views.setTextViewText(R.id.widget_calories, prefs.getString("calories", "0 / 2.000 kcal"));
            views.setTextViewText(R.id.widget_water, prefs.getString("water", "0 / 8 bardak"));
            views.setTextViewText(R.id.widget_steps, prefs.getString("steps", "0 / 8.000 adım"));
            views.setTextViewText(R.id.widget_meals, prefs.getString("meals", "0 / 3 öğün"));
            Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
            if (launch != null) {
                launch.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                PendingIntent pending = PendingIntent.getActivity(
                    context,
                    appWidgetId,
                    launch,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                views.setOnClickPendingIntent(R.id.widget_root, pending);
            }
            manager.updateAppWidget(appWidgetId, views);
        }
    }
}
