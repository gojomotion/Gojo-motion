// The Android app: the single-file web build in a WebView. Files are served on a private https origin so the browser's
// video encoders work; saving goes to the Downloads folder.
package com.gojomotion.app;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.*;
import android.widget.Toast;
import java.io.IOException;
import java.io.OutputStream;

public class MainActivity extends Activity {
    private static final String HOST = "app.gojomotion.invalid";
    private static final int PICK = 1;
    private ValueCallback<Uri[]> picking;
    private WebView web;
    // Catches downloads of in-page files (blob links, attached or not) and hands the bytes to the app in pieces.
    private static final String SAVER = "(()=>{if(window.__saver)return;window.__saver=1;"
        + "const save=async a=>{const blob=await (await fetch(a.href)).blob(),id=GojoFiles.open(a.download||'gojo-file',blob.type);"
        + "for(let i=0;i<blob.size;i+=786432){const s=await new Promise(r=>{const f=new FileReader();f.onload=()=>r(f.result.split(',')[1]||'');f.readAsDataURL(blob.slice(i,i+786432))});if(!GojoFiles.write(id,s))return;}GojoFiles.close(id)};"
        + "const ours=a=>a&&a.hasAttribute('download')&&a.href.startsWith('blob:');"
        + "const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){ours(this)?save(this):click.call(this)};"
        + "document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('a');if(ours(a)){e.preventDefault();save(a)}},true)})()";

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        web.addJavascriptInterface(new Files(), "GojoFiles");
        web.addJavascriptInterface(new Object(), "GojoHot"); // tells the page its updates arrive by themselves
        final Updater updater = new Updater(this);
        final java.io.File downloaded = updater.choose();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!HOST.equals(url.getHost())) return null;
                String path = url.getPath().substring(1);
                String type = path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "text/javascript" : "application/octet-stream";
                try {
                    java.io.File newer = downloaded == null || path.contains("..") ? null : new java.io.File(downloaded, path);
                    return new WebResourceResponse(type, "utf-8", newer != null && newer.isFile() ? new java.io.FileInputStream(newer) : getAssets().open(path));
                }
                catch (IOException e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, null); }
            }
            // Only the app's own pages stay inside: the file bridge must never be reachable from a website.
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (HOST.equals(request.getUrl().getHost())) return false;
                if ("https".equals(request.getUrl().getScheme())) startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()));
                return true;
            }
            @Override public void onPageFinished(WebView view, String url) {
                view.evaluateJavascript(SAVER, null);
                view.postDelayed(() -> view.evaluateJavascript("!!window.gojo", ok -> { if ("true".equals(ok)) updater.booted(); }), 1500);
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picking != null) picking.onReceiveValue(null);
                picking = callback;
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                java.util.List<String> types = new java.util.ArrayList<>();
                boolean onlyTypes = true;
                for (String accept : params.getAcceptTypes()) for (String one : accept.split(",")) {
                    if (one.trim().contains("/")) types.add(one.trim()); else if (!one.trim().isEmpty()) onlyTypes = false;
                }
                if (onlyTypes && !types.isEmpty()) pick.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0]));
                pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                startActivityForResult(pick, PICK);
                return true;
            }
        });
        web.loadUrl("https://" + HOST + "/GojoMotion.html");
        updater.check();
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        if (request != PICK || picking == null) return;
        Uri[] chosen = null;
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                chosen = new Uri[data.getClipData().getItemCount()];
                for (int i = 0; i < chosen.length; i++) chosen[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) chosen = new Uri[] { data.getData() };
        }
        picking.onReceiveValue(chosen);
        picking = null;
    }

    // Back keeps the app (and unsaved seconds) alive instead of closing it.
    @Override public void onBackPressed() { moveTaskToBack(true); }

    private final class Files {
        private final java.util.Map<String, OutputStream> open = new java.util.HashMap<>();
        @JavascriptInterface public synchronized String open(String name, String type) {
            try {
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, name.replaceAll("[\\\\/:*?\"<>|]", "_"));
                if (type != null && !type.isEmpty()) v.put(MediaStore.MediaColumns.MIME_TYPE, type);
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                open.put(uri.toString(), getContentResolver().openOutputStream(uri));
                return uri.toString();
            } catch (Exception e) { say("Could not save the file."); return ""; }
        }
        @JavascriptInterface public synchronized boolean write(String id, String base64) {
            try { open.get(id).write(Base64.decode(base64, Base64.DEFAULT)); return true; }
            catch (Exception e) { say("Could not save the file. Is the phone full?"); return false; }
        }
        @JavascriptInterface public synchronized void close(String id) {
            try { open.remove(id).close(); say("Saved to Downloads"); } catch (Exception e) { say("Could not save the file."); }
        }
        private void say(String text) { runOnUiThread(() -> Toast.makeText(MainActivity.this, text, Toast.LENGTH_LONG).show()); }
    }
}
