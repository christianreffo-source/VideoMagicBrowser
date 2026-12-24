package it.personale.parlaconclaude;

import android.media.MediaDescription;
import android.media.MediaMetadata;
import android.media.browse.MediaBrowser.MediaItem;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Bundle;
import android.service.media.MediaBrowserService;
import java.util.Collections;
import java.util.List;

/** Mostra in Android Auto una sola voce, "Parla con Claude", che apre Claude sul telefono. */
public class ClaudeMediaService extends MediaBrowserService {
    private static final String ROOT = "root";
    private static final String TALK = "talk";

    private MediaSession session;

    @Override
    public void onCreate() {
        super.onCreate();
        session = new MediaSession(this, "ParlaConClaude");
        session.setCallback(new MediaSession.Callback() {
            // onPlay non è gestito apposta: Android Auto può chiamarlo da solo appena si collega l'auto.
            @Override
            public void onPlayFromMediaId(String mediaId, Bundle extras) {
                if (TALK.equals(mediaId)) openClaude();
            }

            // Una ricerca vuota è un generico "metti musica": non deve aprire Claude.
            @Override
            public void onPlayFromSearch(String query, Bundle extras) {
                if (query != null && !query.trim().isEmpty()) openClaude();
            }
        });
        session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, getString(R.string.app_name))
                .build());
        setState(PlaybackState.STATE_PAUSED, null);
        session.setActive(true);
        setSessionToken(session.getSessionToken());
    }

    @Override
    public void onDestroy() {
        session.release();
        super.onDestroy();
    }

    @Override
    public BrowserRoot onGetRoot(String clientPackageName, int clientUid, Bundle rootHints) {
        return new BrowserRoot(ROOT, null);
    }

    @Override
    public void onLoadChildren(String parentId, Result<List<MediaItem>> result) {
        if (!ROOT.equals(parentId)) {
            result.sendResult(Collections.emptyList());
            return;
        }
        MediaDescription talk = new MediaDescription.Builder()
                .setMediaId(TALK)
                .setTitle(getString(R.string.app_name))
                .setSubtitle("Apre Claude sul telefono")
                .build();
        result.sendResult(Collections.singletonList(new MediaItem(talk, MediaItem.FLAG_PLAYABLE)));
    }

    private void openClaude() {
        if (!ClaudeLauncher.canOpenFromCar(this)) {
            setState(PlaybackState.STATE_ERROR, "Da fermo, attiva il permesso sul telefono");
        } else if (!ClaudeLauncher.open(this)) {
            setState(PlaybackState.STATE_ERROR, "App Claude non installata");
        } else {
            setState(PlaybackState.STATE_PAUSED, null);
        }
    }

    private void setState(int state, String error) {
        PlaybackState.Builder builder = new PlaybackState.Builder()
                .setActions(PlaybackState.ACTION_PLAY_FROM_MEDIA_ID
                        | PlaybackState.ACTION_PLAY_FROM_SEARCH)
                .setState(state, 0, 0f);
        if (error != null) builder.setErrorMessage(error);
        session.setPlaybackState(builder.build());
    }
}
