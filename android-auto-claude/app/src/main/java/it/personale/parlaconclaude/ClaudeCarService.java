package it.personale.parlaconclaude;

import android.content.Intent;
import androidx.annotation.NonNull;
import androidx.car.app.CarAppService;
import androidx.car.app.CarContext;
import androidx.car.app.CarToast;
import androidx.car.app.Screen;
import androidx.car.app.Session;
import androidx.car.app.model.Action;
import androidx.car.app.model.MessageTemplate;
import androidx.car.app.model.Template;
import androidx.car.app.validation.HostValidator;

public class ClaudeCarService extends CarAppService {
    @NonNull
    @Override
    public HostValidator createHostValidator() {
        return new HostValidator.Builder(getApplicationContext())
                .addAllowedHosts(androidx.car.app.R.array.hosts_allowlist_sample)
                .build();
    }

    @NonNull
    @Override
    public Session onCreateSession() {
        return new Session() {
            @NonNull
            @Override
            public Screen onCreateScreen(@NonNull Intent intent) {
                return new TalkScreen(getCarContext());
            }
        };
    }

    private static final class TalkScreen extends Screen {
        TalkScreen(CarContext context) {
            super(context);
        }

        @NonNull
        @Override
        public Template onGetTemplate() {
            return new MessageTemplate.Builder("Apri Claude sul telefono")
                    .setTitle("Parla con Claude")
                    .setHeaderAction(Action.APP_ICON)
                    .addAction(new Action.Builder()
                            .setTitle("Parla con Claude")
                            .setOnClickListener(this::openClaude)
                            .build())
                    .build();
        }

        private void openClaude() {
            String message;
            if (!ClaudeLauncher.canOpenFromCar(getCarContext())) {
                message = "Da fermo, attiva il permesso sul telefono";
            } else if (ClaudeLauncher.open(getCarContext().getApplicationContext())) {
                message = "Apro Claude sul telefono";
            } else {
                message = "App Claude non installata";
            }
            CarToast.makeText(getCarContext(), message, CarToast.LENGTH_LONG).show();
        }
    }
}
