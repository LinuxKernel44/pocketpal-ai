package com.pocketpal.modelfolders

import android.app.Activity
import android.content.Intent
import android.os.Environment
import android.os.StatFs
import android.provider.DocumentsContract
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModule
import com.pocketpal.specs.NativeModelFoldersSpec
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.io.File

@ReactModule(name = NativeModelFoldersSpec.NAME)
class ModelFoldersModule(reactContext: ReactApplicationContext) :
    NativeModelFoldersSpec(reactContext) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val resolver = reactContext.contentResolver
    private val documents = SafDocuments(resolver)
    private val files = SafModelFiles(resolver, File(reactContext.cacheDir, "model-folders"))
    private var picking: Promise? = null

    private val onPicked: ActivityEventListener = object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
            if (requestCode != PICK_FOLDER) return
            val promise = picking ?: return
            picking = null
            val tree = data?.data
            if (resultCode != Activity.RESULT_OK || tree == null) {
                promise.resolve(null)
                return
            }
            settle(promise) {
                resolver.takePersistableUriPermission(tree, ACCESS)
                Arguments.createMap().apply {
                    putString("uri", tree.toString())
                    putString("documentId", DocumentsContract.getTreeDocumentId(tree))
                }
            }
        }
    }

    init {
        reactContext.addActivityEventListener(onPicked)
    }

    override fun pickFolder(promise: Promise) {
        val activity = reactApplicationContext.currentActivity
        if (activity == null || picking != null) {
            promise.reject(ERROR, "The folder picker is not available right now")
            return
        }
        picking = promise
        try {
            val intent = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                .addFlags(ACCESS or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
                // Cloud providers hand out pipes, which a model cannot be loaded from.
                .putExtra(Intent.EXTRA_LOCAL_ONLY, true)
            activity.startActivityForResult(intent, PICK_FOLDER)
        } catch (e: Exception) {
            picking = null
            promise.reject(ERROR, e.message, e)
        }
    }

    override fun getGrantedFolders(promise: Promise) = run(promise) {
        Arguments.createArray().apply {
            resolver.persistedUriPermissions
                .filter { it.isReadPermission }
                .forEach { pushString(it.uri.toString()) }
        }
    }

    override fun releaseFolder(uri: String, promise: Promise) = run(promise) {
        resolver.persistedUriPermissions
            .firstOrNull { it.uri.toString() == uri }
            ?.let { resolver.releasePersistableUriPermission(it.uri, ACCESS) }
        null
    }

    override fun listModels(treeUri: String, promise: Promise) = run(promise) {
        val tree = android.net.Uri.parse(treeUri)
        val result = Arguments.createArray()
        val pending = ArrayDeque(listOf(Triple(documents.root(tree), "", 0)))
        var visited = 0
        while (pending.isNotEmpty() && visited < MAX_DIRECTORIES) {
            val (id, prefix, depth) = pending.removeFirst()
            visited++
            for (entry in documents.children(tree, id)) {
                if (entry.name.startsWith(".")) continue
                if (entry.isDirectory) {
                    if (depth < MAX_DEPTH) pending.add(Triple(entry.documentId, "$prefix${entry.name}/", depth + 1))
                } else if (entry.name.endsWith(".gguf", ignoreCase = true)) {
                    result.pushMap(
                        Arguments.createMap().apply {
                            putString("relativePath", prefix + entry.name)
                            putString("documentId", entry.documentId)
                            putDouble("size", entry.size.toDouble())
                        },
                    )
                }
            }
        }
        result
    }

    override fun statFile(path: String, promise: Promise) = run(promise) {
        documents.find(SafLocation.parse(path))?.takeUnless { it.isDirectory }?.let {
            Arguments.createMap().apply {
                putString("uri", it.uri.toString())
                putDouble("size", it.size.toDouble())
            }
        }
    }

    override fun openFile(path: String, promise: Promise) = run(promise) {
        val opened = files.open(SafLocation.parse(path))
        Arguments.createMap().apply {
            putString("handle", opened.handle)
            putString("path", opened.path)
            putString("uri", opened.uri)
        }
    }

    override fun closeFile(handle: String, promise: Promise) = run(promise) {
        files.close(handle)
        null
    }

    /** Free bytes behind a folder, or -1 when the provider does not say. */
    override fun getFreeSpace(treeUri: String, promise: Promise) = run(promise) {
        val tree = android.net.Uri.parse(treeUri)
        if (tree.authority != SafDocuments.EXTERNAL_STORAGE) return@run -1.0
        val volume = documents.root(tree).substringBefore(':')
        val path = if (volume == "primary" || volume == "home") {
            Environment.getExternalStorageDirectory().path
        } else {
            "/storage/$volume"
        }
        try {
            StatFs(path).availableBytes.toDouble()
        } catch (_: IllegalArgumentException) {
            -1.0
        }
    }

    override fun invalidate() {
        reactApplicationContext.removeActivityEventListener(onPicked)
        scope.cancel()
        super.invalidate()
    }

    private fun run(promise: Promise, block: () -> Any?) {
        scope.launch { settle(promise, block) }
    }

    private fun settle(promise: Promise, block: () -> Any?) {
        try {
            promise.resolve(block())
        } catch (e: Exception) {
            promise.reject(ERROR, e.message ?: e.javaClass.simpleName, e)
        }
    }

    companion object {
        private const val ERROR = "MODEL_FOLDER_ERROR"
        private const val PICK_FOLDER = 0x5AF
        private const val ACCESS =
            Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
        private const val MAX_DEPTH = 8
        private const val MAX_DIRECTORIES = 5000
    }
}
