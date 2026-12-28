// Hot updates: newer web files from the website are used in place of the bundled ones, without reinstalling.
// A download takes effect on the next open. One that fails to start twice is thrown away; the bundled copy always works.
package com.gojomotion.app;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;

final class Updater {
    private static final String SITE = "https://gojomotion.github.io/Gojo-motion/hot/";
    private static final String[] FILES = { "GojoMotion.html", "ai/engine.js" };
    private final Context context;
    private final SharedPreferences prefs;
    private final File live, next;

    Updater(Context context) {
        this.context = context;
        prefs = context.getSharedPreferences("updater", Context.MODE_PRIVATE);
        live = new File(context.getFilesDir(), "web");
        next = new File(context.getFilesDir(), "web-next");
    }

    /** The folder of downloaded files to serve this time, or null for the bundled ones. */
    File choose() {
        if (new File(next, "version.txt").exists()) { delete(live); next.renameTo(live); prefs.edit().remove("tries").apply(); }
        String version = read(new File(live, "version.txt"));
        if (version == null || !newer(version, bundled()) || version.equals(prefs.getString("bad", ""))) return null;
        int tries = prefs.getInt("tries", 0);
        if (tries >= 2) { prefs.edit().putString("bad", version).remove("tries").apply(); delete(live); return null; }
        prefs.edit().putInt("tries", tries + 1).commit();
        return live;
    }

    void booted() { prefs.edit().remove("tries").apply(); }

    /** Looks for a newer version in the background. Offline or a broken download changes nothing. */
    void check() {
        new Thread(() -> {
            try {
                String version = new String(fetch("version.txt"), "UTF-8").trim();
                String have = read(new File(live, "version.txt"));
                if (!version.matches("[0-9.]+") || !newer(version, bundled()) || (have != null && !newer(version, have)) || version.equals(prefs.getString("bad", ""))) return;
                File part = new File(context.getFilesDir(), "web-part");
                delete(part);
                for (String name : FILES) write(new File(part, name), fetch(name));
                String page = read(new File(part, "GojoMotion.html"));
                if (page == null || page.length() < 500_000 || !page.trim().endsWith("</html>")) return;
                write(new File(part, "version.txt"), version.getBytes("UTF-8"));
                delete(next);
                part.renameTo(next);
            } catch (IOException ignored) { }
        }).start();
    }

    private String bundled() {
        try (InputStream in = context.getAssets().open("version.txt")) { return new String(all(in), "UTF-8").trim(); }
        catch (IOException e) { return "0"; }
    }
    static boolean newer(String a, String b) {
        String[] x = a.split("\\."), y = b.split("\\.");
        for (int i = 0; i < Math.max(x.length, y.length); i++) {
            int m = i < x.length ? Integer.parseInt(x[i]) : 0, n = i < y.length ? Integer.parseInt(y[i]) : 0;
            if (m != n) return m > n;
        }
        return false;
    }
    private static byte[] fetch(String name) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(SITE + name).openConnection();
        c.setConnectTimeout(8000);
        c.setReadTimeout(20000);
        c.setUseCaches(false);
        if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
        try (InputStream in = c.getInputStream()) { return all(in); }
    }
    private static byte[] all(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buffer = new byte[65536];
        for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
        return out.toByteArray();
    }
    private static String read(File f) {
        try (InputStream in = new FileInputStream(f)) { return new String(all(in), "UTF-8").trim(); }
        catch (IOException e) { return null; }
    }
    private static void write(File f, byte[] data) throws IOException {
        f.getParentFile().mkdirs();
        try (OutputStream out = new FileOutputStream(f)) { out.write(data); }
    }
    private static void delete(File f) {
        File[] inside = f.listFiles();
        if (inside != null) for (File child : inside) delete(child);
        f.delete();
    }
}
