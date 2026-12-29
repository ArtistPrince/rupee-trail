package app.expensediary;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

/** Talks to the website, and remembers this phone's key. The key can only hand messages in; it can't read anything back. */
final class Diary {
    static final String HOST = "my-expense-diary.vercel.app", SITE = "https://" + HOST;

    static final class Answer { final int status; final String body; Answer(int s, String b) { status = s; body = b; } }

    private Diary() {}

    private static SharedPreferences box(Context c) { return c.getSharedPreferences("diary", Context.MODE_PRIVATE); }
    static String key(Context c) { return box(c).getString("key", null); }
    static String owner(Context c) { return box(c).getString("owner", ""); }
    static void turnOn(Context c, String key, String owner) { box(c).edit().putString("key", key).putString("owner", owner).commit(); }
    static void turnOff(Context c) { box(c).edit().clear().commit(); }

    static Answer call(String method, String path, String cookies, String key, JSONObject body) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(SITE + path).openConnection();
        try {
            h.setRequestMethod(method); h.setConnectTimeout(20000); h.setReadTimeout(30000); h.setInstanceFollowRedirects(false);
            h.setRequestProperty("X-Rupee-Trail", "1");
            if (cookies != null) h.setRequestProperty("Cookie", cookies);
            if (key != null) h.setRequestProperty("Authorization", "Bearer " + key);
            if (body != null) {
                h.setDoOutput(true); h.setRequestProperty("Content-Type", "application/json");
                byte[] b = body.toString().getBytes(StandardCharsets.UTF_8); h.setFixedLengthStreamingMode(b.length); h.getOutputStream().write(b);
            }
            int status = h.getResponseCode();
            ByteArrayOutputStream all = new ByteArrayOutputStream();
            try (InputStream in = status < 400 ? h.getInputStream() : h.getErrorStream()) { byte[] part = new byte[8192]; for (int n; in != null && (n = in.read(part)) > 0; ) all.write(part, 0, n); }
            return new Answer(status, all.toString("UTF-8"));
        } finally { h.disconnect(); }
    }

    static Answer send(String key, String text, String sender) throws IOException {
        try { return call("POST", "/api/sms", null, key, new JSONObject().put("message", text).put("sender", sender)); } catch (JSONException e) { throw new IOException(e); }
    }
}
