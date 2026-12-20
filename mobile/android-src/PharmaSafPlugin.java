package com.pharmamitra.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;

/** Storage Access Framework folder: user picks a folder once, we keep it and write Bills/Inventory/Backups inside "Pharmamitra". */
@CapacitorPlugin(name = "PharmaSaf")
public class PharmaSafPlugin extends Plugin {
    private static final String ROOT_NAME = "Pharmamitra";
    private static final String DIR = DocumentsContract.Document.MIME_TYPE_DIR;

    private String savedTree() {
        return getContext().getSharedPreferences("pm_saf", Context.MODE_PRIVATE).getString("tree", null);
    }

    private ContentResolver cr() {
        return getContext().getContentResolver();
    }

    /** Find a child (by display name) under a document id; returns its document id or null. */
    private String find(Uri tree, String parentId, String name) {
        Uri kids = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentId);
        Cursor c = null;
        try {
            c = cr().query(kids, new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null);
            while (c != null && c.moveToNext()) {
                if (name.equals(c.getString(1))) return c.getString(0);
            }
        } catch (Exception e) {
            // ignore
        } finally {
            if (c != null) c.close();
        }
        return null;
    }

    private String findOrMake(Uri tree, String parentId, String name, String mime) throws Exception {
        String id = find(tree, parentId, name);
        if (id != null) return id;
        Uri parent = DocumentsContract.buildDocumentUriUsingTree(tree, parentId);
        Uri made = DocumentsContract.createDocument(cr(), parent, mime, name);
        if (made == null) throw new Exception("Could not create " + name);
        return DocumentsContract.getDocumentId(made);
    }

    private String displayName(Uri tree, String docId) {
        Uri doc = DocumentsContract.buildDocumentUriUsingTree(tree, docId);
        Cursor c = null;
        try {
            c = cr().query(doc, new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME}, null, null, null);
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception e) {
            // ignore
        } finally {
            if (c != null) c.close();
        }
        return ROOT_NAME;
    }

    /** Document id of the "Pharmamitra" root (the picked folder itself if it is already called Pharmamitra). */
    private String rootId(Uri tree) throws Exception {
        String treeId = DocumentsContract.getTreeDocumentId(tree);
        if (ROOT_NAME.equalsIgnoreCase(displayName(tree, treeId))) return treeId;
        return findOrMake(tree, treeId, ROOT_NAME, DIR);
    }

    @PluginMethod
    public void pick(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        startActivityForResult(call, i, "pickResult");
    }

    @ActivityCallback
    private void pickResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("cancelled");
            return;
        }
        Uri tree = result.getData().getData();
        try {
            cr().takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            getContext().getSharedPreferences("pm_saf", Context.MODE_PRIVATE).edit().putString("tree", tree.toString()).apply();
            String root = rootId(tree);
            findOrMake(tree, root, "Bills", DIR);
            findOrMake(tree, root, "Inventory", DIR);
            findOrMake(tree, root, "Backups", DIR);
            JSObject o = new JSObject();
            o.put("bound", true);
            o.put("name", ROOT_NAME);
            call.resolve(o);
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject o = new JSObject();
        String t = savedTree();
        boolean ok = false;
        if (t != null) {
            try {
                Uri tree = Uri.parse(t);
                for (android.content.UriPermission p : cr().getPersistedUriPermissions()) {
                    if (p.getUri().equals(tree) && p.isWritePermission()) ok = true;
                }
            } catch (Exception e) {
                ok = false;
            }
        }
        o.put("bound", ok);
        o.put("name", ROOT_NAME);
        call.resolve(o);
    }

    @PluginMethod
    public void write(PluginCall call) {
        String t = savedTree();
        String sub = call.getString("sub");
        String name = call.getString("name");
        String data = call.getString("data");
        String mime = call.getString("mime", "application/octet-stream");
        if (t == null || sub == null || name == null || data == null) {
            call.reject("bad request");
            return;
        }
        try {
            Uri tree = Uri.parse(t);
            String root = rootId(tree);
            String dir = findOrMake(tree, root, sub, DIR);
            String fileId = find(tree, dir, name);
            Uri fileUri;
            if (fileId != null) {
                fileUri = DocumentsContract.buildDocumentUriUsingTree(tree, fileId);
            } else {
                fileUri = DocumentsContract.createDocument(cr(), DocumentsContract.buildDocumentUriUsingTree(tree, dir), mime, name);
            }
            if (fileUri == null) throw new Exception("Could not create file");
            OutputStream os = cr().openOutputStream(fileUri, "wt");
            if (os == null) throw new Exception("Could not open file");
            try {
                os.write(Base64.decode(data, Base64.DEFAULT));
            } finally {
                os.close();
            }
            call.resolve();
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void list(PluginCall call) {
        String t = savedTree();
        String sub = call.getString("sub");
        JSObject o = new JSObject();
        JSArray names = new JSArray();
        long total = 0;
        try {
            if (t != null && sub != null) {
                Uri tree = Uri.parse(t);
                String dir = find(tree, rootId(tree), sub);
                if (dir != null) {
                    Cursor c = cr().query(DocumentsContract.buildChildDocumentsUriUsingTree(tree, dir),
                            new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_SIZE}, null, null, null);
                    try {
                        while (c != null && c.moveToNext()) {
                            names.put(c.getString(0));
                            if (!c.isNull(1)) total += c.getLong(1);
                        }
                    } finally {
                        if (c != null) c.close();
                    }
                }
            }
        } catch (Exception e) {
            // return what we have
        }
        o.put("names", names);
        o.put("bytes", total);
        call.resolve(o);
    }

    @PluginMethod
    public void openFolder(PluginCall call) {
        String t = savedTree();
        String sub = call.getString("sub");
        if (t == null || sub == null) {
            call.reject("no folder");
            return;
        }
        try {
            Uri tree = Uri.parse(t);
            String dir = findOrMake(tree, rootId(tree), sub, DIR);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(DocumentsContract.buildDocumentUriUsingTree(tree, dir), DIR);
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No app can open folders");
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    @PluginMethod
    public void openFile(PluginCall call) {
        String sub = call.getString("sub");
        String name = call.getString("name");
        String mime = call.getString("mime", "application/pdf");
        if (sub == null || name == null) {
            call.reject("bad request");
            return;
        }
        try {
            Uri uri = null;
            String t = savedTree();
            if (t != null) {
                Uri tree = Uri.parse(t);
                String dir = find(tree, rootId(tree), sub);
                String id = dir == null ? null : find(tree, dir, name);
                if (id != null) uri = DocumentsContract.buildDocumentUriUsingTree(tree, id);
            }
            if (uri == null) {
                java.io.File f = new java.io.File(
                    android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOCUMENTS),
                    ROOT_NAME + "/" + sub + "/" + name
                );
                if (f.exists()) {
                    uri = androidx.core.content.FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
                }
            }
            if (uri == null) {
                call.reject("notfound");
                return;
            }
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, mime);
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("nopdfapp");
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }
}
