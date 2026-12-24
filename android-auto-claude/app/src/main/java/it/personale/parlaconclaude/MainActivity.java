package it.personale.parlaconclaude;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.Toast;

public class MainActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);

        Button talk = new Button(this);
        talk.setText("Parla con Claude");
        talk.setOnClickListener(v -> {
            if (!ClaudeLauncher.open(this)) {
                Toast.makeText(this, "Installa prima l'app Claude", Toast.LENGTH_LONG).show();
            }
        });
        layout.addView(talk);

        Button permission = new Button(this);
        permission.setText("Consenti l'apertura dall'auto");
        permission.setOnClickListener(v -> startActivity(new Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + getPackageName()))));
        layout.addView(permission);
        setContentView(layout);
    }
}
