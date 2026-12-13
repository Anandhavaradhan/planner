package io.github.anandhavaradhan.weekdayplanner;

import android.content.res.Configuration;
import android.os.Bundle;
import android.view.View;
import androidx.activity.EdgeToEdge;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        paintBars();
    }

    @Override
    public void onResume() {
        super.onResume();
        paintBars();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        paintBars();
    }

    /* On phones with an older WebView, Android keeps the app out from under the status bar and the
       gesture bar, and shows the window background there. Paint those strips in the planner's own
       colours (indigo on top, the menu colour below) so the clock and battery stay readable. */
    private void paintBars() {
        final View decor = getWindow().getDecorView();
        decor.post(() -> {
            decor.setBackground(ContextCompat.getDrawable(this, R.drawable.window_bg));
            boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
            WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), decor);
            bars.setAppearanceLightStatusBars(false);
            bars.setAppearanceLightNavigationBars(!night);
        });
    }
}
