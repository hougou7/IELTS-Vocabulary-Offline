package com.ielts.vocabulary.offline;

import android.app.Activity;
import android.content.Intent;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.widget.Toast;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    private static final String BASE = "https://appassets.androidplatform.net/assets/";
    private WebView web;
    private String pending;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                String url = r.getUrl().toString();
                if (url.startsWith(BASE) && !url.contains("..")) {
                    String path = url.substring(BASE.length());
                    String ext = MimeTypeMap.getFileExtensionFromUrl(url);
                    String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                    if (ext.equals("js")) mime = "application/javascript";
                    if (ext.equals("mp3")) mime = "audio/mpeg";
                    try {
                        return new WebResourceResponse(mime, null, getAssets().open(path));
                    } catch (IOException ignored) { }
                }
                return new WebResourceResponse("text/plain", "UTF-8", null);
            }
        });
        web.addJavascriptInterface(new Exporter(), "StudyFiles");
        setContentView(web);
        web.loadUrl(BASE + "index.html");
    }

    public class Exporter {
        // WebView can defer localStorage writes beyond process shutdown.
        // This bridge runs on the WebView bridge thread, not the UI thread.
        @JavascriptInterface public String readProgress() {
            return getSharedPreferences("study", MODE_PRIVATE).getString("progress", "");
        }

        @JavascriptInterface public boolean saveProgress(String json) {
            if (json == null || json.length() > 4000000) return false;
            return getSharedPreferences("study", MODE_PRIVATE).edit()
                .putString("progress", json).commit();
        }


        @JavascriptInterface public void exportWords(String text) {
            if (text == null || text.length() > 4000000) return;
            runOnUiThread(() -> {
                if (pending != null) return;
                pending = text;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("text/plain")
                    .putExtra(Intent.EXTRA_TITLE, "IELTS-Anki.tsv");
                try { startActivityForResult(intent, 7); }
                catch (android.content.ActivityNotFoundException e) {
                    pending = null;
                    message("未找到文件管理器");
                }
            });
        }
    }

    private void message(String text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != 7) return;
        String words = pending;
        pending = null;
        if (result != RESULT_OK || data == null || data.getData() == null) return;
        if (words == null) { message("请重新导出"); return; }
        Uri file = data.getData();
        new Thread(() -> {
            try (OutputStream out = getContentResolver().openOutputStream(file)) {
                if (out == null) throw new IOException();
                out.write(words.getBytes(StandardCharsets.UTF_8));
            } catch (IOException | SecurityException e) {
                runOnUiThread(() -> message("保存失败，请重试"));
                return;
            }
            runOnUiThread(() -> message("词表已保存"));
        }).start();
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("!!(window.IeltsAndroid && IeltsAndroid.handleBack())",
            handled -> { if (!"true".equals(handled)) finish(); });
    }
    @Override protected void onPause() {
        web.evaluateJavascript("window.IeltsAndroid && IeltsAndroid.pauseForBackground()", null);
        web.onPause();
        super.onPause();
    }
    @Override protected void onResume() {
        super.onResume();
        web.onResume();
    }
    @Override protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
