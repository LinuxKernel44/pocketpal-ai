package com.pocketpal.modelfolders

import android.content.ContentResolver
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import java.io.FileNotFoundException
import java.io.IOException

/**
 * A file inside a folder the user granted through the Storage Access Framework,
 * written as `<tree uri>#<relative/path>`. Tree URIs are percent-encoded, so the
 * first `#` always ends the URI.
 */
data class SafLocation(val tree: Uri, val segments: List<String>) {
    val name: String get() = segments.last()

    fun sibling(name: String) = copy(segments = segments.dropLast(1) + name)

    companion object {
        private const val SEPARATOR = '#'

        fun isSaf(path: String) = path.startsWith("content://")

        fun parse(path: String): SafLocation {
            val cut = path.indexOf(SEPARATOR)
            require(isSaf(path) && cut > 0) { "Not a folder location: $path" }
            val segments = path.substring(cut + 1).split('/')
            require(segments.all { it.isNotEmpty() && it != "." && it != ".." }) {
                "Unsafe folder location: $path"
            }
            return SafLocation(Uri.parse(path.substring(0, cut)), segments)
        }
    }
}

data class SafEntry(
    val uri: Uri,
    val documentId: String,
    val name: String,
    val isDirectory: Boolean,
    val size: Long,
    val modified: Long,
)

/** The few DocumentsContract operations the app needs. Failures surface as IOException. */
class SafDocuments(private val resolver: ContentResolver) {

    fun root(tree: Uri): String = DocumentsContract.getTreeDocumentId(tree)

    fun children(tree: Uri, parentId: String): List<SafEntry> =
        query(tree, DocumentsContract.buildChildDocumentsUriUsingTree(tree, parentId))

    fun find(location: SafLocation): SafEntry? {
        directLookup(location)?.let { return it }
        var parentId = root(location.tree)
        var entry: SafEntry? = null
        for ((index, segment) in location.segments.withIndex()) {
            entry = children(location.tree, parentId).firstOrNull { it.name == segment } ?: return null
            if (index < location.segments.lastIndex && !entry.isDirectory) return null
            parentId = entry.documentId
        }
        return entry
    }

    /** Creates the file and any missing parent directory. */
    fun create(location: SafLocation): Uri = guard {
        var parentId = root(location.tree)
        for (segment in location.segments.dropLast(1)) {
            val existing = children(location.tree, parentId).firstOrNull { it.name == segment }
            if (existing != null && !existing.isDirectory) throw IOException("$segment is not a folder")
            parentId = existing?.documentId
                ?: DocumentsContract.getDocumentId(createIn(location.tree, parentId, Document.MIME_TYPE_DIR, segment))
        }
        createIn(location.tree, parentId, BINARY, location.name)
    }

    fun delete(uri: Uri): Boolean = guard { DocumentsContract.deleteDocument(resolver, uri) }

    fun rename(uri: Uri, name: String): Boolean = guard {
        DocumentsContract.renameDocument(resolver, uri, name) != null
    }

    private fun createIn(tree: Uri, parentId: String, mime: String, name: String): Uri {
        val parent = DocumentsContract.buildDocumentUriUsingTree(tree, parentId)
        return DocumentsContract.createDocument(resolver, parent, mime, name)
            ?: throw IOException("Could not create $name")
    }

    // The device's own storage uses path-like document ids, which spares one
    // listing per directory level. Anything else falls back to the walk.
    private fun directLookup(location: SafLocation): SafEntry? {
        if (location.tree.authority != EXTERNAL_STORAGE) return null
        val root = root(location.tree)
        val separator = if (root.endsWith(':')) "" else "/"
        val documentId = root + separator + location.segments.joinToString("/")
        return try {
            query(location.tree, DocumentsContract.buildDocumentUriUsingTree(location.tree, documentId))
                .firstOrNull()
                ?.takeIf { it.name == location.name }
        } catch (_: IOException) {
            null
        }
    }

    private fun query(tree: Uri, uri: Uri): List<SafEntry> = guard {
        val cursor = resolver.query(uri, COLUMNS, null, null, null)
            ?: throw FileNotFoundException("Folder is not reachable: $uri")
        cursor.use {
            buildList {
                while (it.moveToNext()) {
                    val id = it.getString(0)
                    add(
                        SafEntry(
                            uri = DocumentsContract.buildDocumentUriUsingTree(tree, id),
                            documentId = id,
                            name = it.getString(1) ?: "",
                            isDirectory = it.getString(2) == Document.MIME_TYPE_DIR,
                            size = it.getLong(3),
                            modified = it.getLong(4),
                        ),
                    )
                }
            }
        }
    }

    private inline fun <T> guard(block: () -> T): T =
        try {
            block()
        } catch (e: IOException) {
            throw e
        } catch (e: Exception) {
            // SecurityException when access was revoked, IllegalArgumentException
            // when the provider no longer knows the document.
            throw IOException(e.message ?: e.javaClass.simpleName, e)
        }

    companion object {
        const val EXTERNAL_STORAGE = "com.android.externalstorage.documents"
        private const val BINARY = "application/octet-stream"
        private val COLUMNS = arrayOf(
            Document.COLUMN_DOCUMENT_ID,
            Document.COLUMN_DISPLAY_NAME,
            Document.COLUMN_MIME_TYPE,
            Document.COLUMN_SIZE,
            Document.COLUMN_LAST_MODIFIED,
        )
    }
}
