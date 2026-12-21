package fr.albayaan.portal;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

public final class PortalActivity extends Activity {
    private static final String HOST = "al-bayaan.vercel.app";
    private static final String START = "https://" + HOST + "/";
    private static final String AGENT = " ALBAYAAN-Android/1.0.0";
    private static final int CHOOSER = 48;
    private static final int GREEN = Color.rgb(6, 78, 59);
    private WebView web;
    private FrameLayout stage;
    private LinearLayout offline;
    private ProgressBar progress;
    private String retryUrl = START;
    private ValueCallback<Uri[]> pendingFile;

    private static boolean isPortal(Uri uri) {
        return uri != null && "https".equalsIgnoreCase(uri.getScheme())
            && HOST.equalsIgnoreCase(uri.getHost()) && uri.getUserInfo() == null
            && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(GREEN);
        stage = new FrameLayout(this);
        stage.setBackgroundColor(Color.rgb(248, 250, 252));
        frame.addView(stage, new FrameLayout.LayoutParams(-1, -1));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets system = insets.getInsets(
                    WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                android.graphics.Insets ime = insets.getInsets(WindowInsets.Type.ime());
                view.setPadding(system.left, system.top, system.right, Math.max(system.bottom, ime.bottom));
                return insets;
            });
        }
        setContentView(frame);

        web = new WebView(this);
        stage.addView(web, new FrameLayout.LayoutParams(-1, -1));
        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        stage.addView(progress, new FrameLayout.LayoutParams(-1, dp(3), Gravity.TOP));
        offline = new LinearLayout(this);
        offline.setGravity(Gravity.CENTER);
        offline.setOrientation(LinearLayout.VERTICAL);
        offline.setPadding(dp(24), dp(24), dp(24), dp(24));
        offline.setBackgroundColor(Color.rgb(248, 250, 252));
        TextView message = new TextView(this);
        message.setText("AL-BAYAAN est momentanément inaccessible. Vérifiez votre connexion, puis réessayez.");
        message.setTextSize(16);
        message.setTextColor(GREEN);
        message.setGravity(Gravity.CENTER);
        offline.addView(message);
        Button retry = new Button(this);
        retry.setText("Réessayer");
        retry.setOnClickListener(v -> load(retryUrl));
        offline.addView(retry);
        stage.addView(offline, new FrameLayout.LayoutParams(-1, -1));
        offline.setVisibility(View.GONE);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setUserAgentString(settings.getUserAgentString() + AGENT);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                Uri url = request.getUrl();
                if (isPortal(url)) return false;
                if (request.hasGesture()) openExternal(url);
                return true;
            }

            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
                if (isPortal(Uri.parse(url))) {
                    retryUrl = url;
                    progress.setVisibility(View.VISIBLE);
                }
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showConnectionError();
            }

            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame() && response.getStatusCode() >= 500) showConnectionError();
            }

            // Do not override SSL errors: Android's default is to cancel the load.
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onProgressChanged(WebView view, int value) {
                progress.setProgress(value);
                progress.setVisibility(value < 100 && offline.getVisibility() != View.VISIBLE ? View.VISIBLE : View.GONE);
            }

            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (!isPortal(Uri.parse(view.getUrl() == null ? "" : view.getUrl()))) return false;
                if (pendingFile != null) pendingFile.onReceiveValue(null);
                pendingFile = callback;
                try {
                    startActivityForResult(params.createIntent(), CHOOSER);
                } catch (ActivityNotFoundException e) {
                    pendingFile = null;
                    callback.onReceiveValue(null);
                }
                return true;
            }
        });
        web.setDownloadListener((url, agent, disposition, mime, length) -> {
            Uri file = Uri.parse(url);
            String scheme = file.getScheme();
            if ("https".equalsIgnoreCase(scheme)) openExternal(file);
            else Toast.makeText(this, "Ouvrez AL-BAYAAN dans Chrome pour exporter ce fichier.", Toast.LENGTH_LONG).show();
        });

        if (state == null || web.restoreState(state) == null) load(START);
    }

    private void load(String url) {
        offline.setVisibility(View.GONE);
        web.setVisibility(View.VISIBLE);
        progress.setVisibility(View.VISIBLE);
        web.loadUrl(isPortal(Uri.parse(url)) ? url : START);
    }

    private void showConnectionError() {
        progress.setVisibility(View.GONE);
        web.setVisibility(View.GONE);
        offline.setVisibility(View.VISIBLE);
    }

    private void openExternal(Uri uri) {
        String scheme = uri.getScheme();
        if ("tel".equalsIgnoreCase(scheme) || "mailto".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)) {
            try {
                Intent open = new Intent("tel".equalsIgnoreCase(scheme) ? Intent.ACTION_DIAL : Intent.ACTION_VIEW, uri);
                open.addCategory(Intent.CATEGORY_BROWSABLE);
                startActivity(open);
            } catch (ActivityNotFoundException ignored) {
                Toast.makeText(this, "Aucune application disponible pour ce lien.", Toast.LENGTH_SHORT).show();
            }
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == CHOOSER && pendingFile != null) {
            Uri[] files = WebChromeClient.FileChooserParams.parseResult(result, data);
            ValueCallback<Uri[]> callback = pendingFile;
            pendingFile = null;
            Uri page = Uri.parse(web.getUrl() == null ? "" : web.getUrl());
            if (files != null) {
                for (Uri file : files) if (file == null || !"content".equals(file.getScheme())) { files = null; break; }
            }
            callback.onReceiveValue(isPortal(page) ? files : null);
        }
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        web.saveState(state);
    }

    @Override public void onBackPressed() {
        if (web.canGoBack()) { offline.setVisibility(View.GONE); web.setVisibility(View.VISIBLE); web.goBack(); }
        else super.onBackPressed();
    }

    @Override protected void onDestroy() {
        if (pendingFile != null) { pendingFile.onReceiveValue(null); pendingFile = null; }
        stage.removeView(web);
        web.destroy();
        super.onDestroy();
    }
}
