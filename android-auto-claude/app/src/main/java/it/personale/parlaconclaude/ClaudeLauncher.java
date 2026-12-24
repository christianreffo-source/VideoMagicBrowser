package it.personale.parlaconclaude;

import android.content.Context;
import android.content.Intent;
import android.provider.Settings;

final class ClaudeLauncher {
    private static final String CLAUDE_PACKAGE = "com.anthropic.claude";

    private ClaudeLauncher() {}

    static boolean canOpenFromCar(Context context) {
        return Settings.canDrawOverlays(context);
    }

    /** Restituisce false se l'app Claude non è installata. */
    static boolean open(Context context) {
        Intent intent = context.getPackageManager().getLaunchIntentForPackage(CLAUDE_PACKAGE);
        if (intent == null) return false;
        context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        return true;
    }
}
