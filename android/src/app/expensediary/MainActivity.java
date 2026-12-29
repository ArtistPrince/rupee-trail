package app.expensediary;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.util.Objects;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

/** The website, with a strip below it that turns bank messages on. */
public class MainActivity extends Activity {
    private static final int ASK_SMS = 1, PICK_FILE = 2;
    private static final Pattern SESSION = Pattern.compile("(?:^|;\\s*)rt=([A-Za-z0-9_-]{43})");
    private final Handler main = new Handler(Looper.getMainLooper());
    private WebView web; private LinearLayout strip; private Button on;
    private ValueCallback<Uri[]> picking;
    private String seen, email; private boolean busy;

    private final Runnable watch = new Runnable() { @Override public void run() { look(); main.postDelayed(this, 2000); } };

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        LinearLayout all = new LinearLayout(this); all.setOrientation(LinearLayout.VERTICAL); all.setBackgroundColor(getColor(R.color.deep));
        web = new WebView(this); web.setBackgroundColor(getColor(R.color.deep));
        all.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        all.addView(strip(), new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        setContentView(all);

        WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if ("https".equals(u.getScheme()) && Diary.HOST.equals(u.getHost())) return false;
                // Only ordinary web links leave the app.
                if (r.isForMainFrame() && ("https".equals(u.getScheme()) || "http".equals(u.getScheme()))) try { startActivity(new Intent(Intent.ACTION_VIEW, u).addCategory(Intent.CATEGORY_BROWSABLE)); } catch (ActivityNotFoundException e) { /* no browser */ }
                return true;
            }
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) v.loadDataWithBaseURL(null, "<meta name=viewport content='width=device-width'><body style='background:#161b3d;color:#fff;font:18px sans-serif;display:grid;place-content:center;min-height:90vh;text-align:center;gap:20px'><b>No connection</b><a style='color:#9fb4ff' href='" + Diary.SITE + "/'>Try again</a>", "text/html", "utf-8", null);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> done, FileChooserParams p) {
                if (picking != null) picking.onReceiveValue(null);
                picking = done;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                try { startActivityForResult(i, PICK_FILE); return true; } catch (ActivityNotFoundException e) { picking = null; return false; }
            }
        });
        web.setDownloadListener((url, agent, disposition, type, size) -> {
            if (!url.startsWith(Diary.SITE + "/")) return;
            String name = URLUtil.guessFileName(url, disposition, type);
            getSystemService(DownloadManager.class).enqueue(new DownloadManager.Request(Uri.parse(url)).addRequestHeader("Cookie", CookieManager.getInstance().getCookie(Diary.SITE)).setMimeType(type)
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED).setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name));
            say("Saving to Downloads.");
        });
        if (saved == null || web.restoreState(saved) == null) web.loadUrl(Diary.SITE + "/");
    }

    private int dp(int n) { return Math.round(n * getResources().getDisplayMetrics().density); }
    private void say(String text) { Toast.makeText(this, text, Toast.LENGTH_LONG).show(); }

    private View strip() {
        strip = new LinearLayout(this); strip.setGravity(Gravity.CENTER_VERTICAL); strip.setPadding(dp(16), dp(8), dp(8), dp(8)); strip.setVisibility(View.GONE);
        TextView t = new TextView(this); t.setText("Save bank messages by themselves"); t.setTextColor(Color.WHITE); t.setTextSize(15);
        on = new Button(this); on.setText("Turn on"); on.setAllCaps(false); on.setOnClickListener((v) -> explain());
        strip.addView(t, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1)); strip.addView(on);
        return strip;
    }

    @Override protected void onResume() { super.onResume(); web.onResume(); main.post(watch); }
    @Override protected void onPause() { main.removeCallbacks(watch); CookieManager.getInstance().flush(); web.onPause(); super.onPause(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }

    private static String session() { String c = CookieManager.getInstance().getCookie(Diary.SITE); Matcher m = SESSION.matcher(c == null ? "" : c); return m.find() ? m.group(1) : null; }
    private boolean allowed() { return checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED; }

    /** Notices signing in, signing out, and somebody else signing in. */
    private void look() {
        String now = session();
        if (now == null) { seen = null; email = null; }
        else if (!now.equals(seen) && !busy) {
            busy = true;
            new Thread(() -> {
                String who = null;
                try { Diary.Answer a = Diary.call("GET", "/api/base", "rt=" + now, null, null); if (a.status == 200) who = new JSONObject(a.body).optString("email", ""); } catch (Exception e) { /* tried again in 2 seconds */ }
                final String found = who;
                main.post(() -> {
                    busy = false;
                    if (found == null || !now.equals(session())) return;
                    seen = now; email = found;
                    // Messages must never go to the last person's account.
                    if (Diary.key(this) != null && !Objects.equals(Diary.owner(this), found)) Diary.turnOff(this);
                });
            }).start();
        }
        strip.setVisibility(email != null && (Diary.key(this) == null || !allowed()) ? View.VISIBLE : View.GONE);
    }

    private void explain() {
        new AlertDialog.Builder(this).setTitle("Save bank messages by themselves")
            .setMessage("When a new SMS about a payment arrives, this app sends its text to your My Expense Diary account, also when the app is closed. The amount, date and payee are saved there, not the message.\n\nMessages from people and one-time codes stay on this phone. Messages you already have are not read.")
            .setNegativeButton("Not now", null).setPositiveButton("Continue", (d, w) -> { if (allowed()) connect(); else requestPermissions(new String[] { Manifest.permission.RECEIVE_SMS }, ASK_SMS); }).show();
    }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] given) {
        if (code != ASK_SMS) return;
        if (allowed()) { connect(); return; }
        if (!shouldShowRequestPermissionRationale(Manifest.permission.RECEIVE_SMS)) new AlertDialog.Builder(this).setTitle("SMS is not allowed").setMessage("To turn this on, open Settings, then Permissions, then SMS, and choose Allow.")
            .setNegativeButton("Not now", null).setPositiveButton("Open settings", (d, w) -> startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null)))).show();
    }

    /** Makes this phone's own key, so nobody has to copy one. */
    private void connect() {
        String now = session(), who = email;
        if (now == null || who == null) { say("Sign in first."); return; }
        if (Diary.key(this) != null) { look(); return; }
        on.setEnabled(false);
        new Thread(() -> {
            String problem = "No connection. Try again.";
            try {
                Diary.Answer a = Diary.call("POST", "/api/phone-keys", "rt=" + now, null, new JSONObject().put("name", "Android phone"));
                if (a.status == 200) {
                    String key = new JSONObject(a.body).getString("key");
                    Diary.turnOn(this, key, who); problem = null;
                    Diary.send(key, "rupee trail test", null);
                } else problem = "That did not work. Sign in again, then try once more.";
            } catch (Exception e) { /* the message above says it */ }
            final String text = problem;
            main.post(() -> { on.setEnabled(true); say(text == null ? "Bank messages are on." : text); look(); });
        }).start();
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        if (code != PICK_FILE || picking == null) return;
        Uri[] files = null;
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) { files = new Uri[data.getClipData().getItemCount()]; for (int i = 0; i < files.length; i++) files[i] = data.getClipData().getItemAt(i).getUri(); }
            else if (data.getData() != null) files = new Uri[] { data.getData() };
        }
        picking.onReceiveValue(files); picking = null;
    }
}
