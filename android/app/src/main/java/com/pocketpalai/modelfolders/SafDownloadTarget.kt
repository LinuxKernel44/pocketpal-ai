package com.pocketpal.modelfolders

import android.content.ContentResolver
import android.net.Uri
import com.pocketpal.download.DownloadEngine
import com.pocketpal.download.DownloadTarget
import java.io.IOException
import java.io.OutputStream

/** A download written straight into a granted folder. */
class SafDownloadTarget(
    private val resolver: ContentResolver,
    destination: String,
) : DownloadTarget {
    private val documents = SafDocuments(resolver)
    private val file = SafLocation.parse(destination)
    private val part = file.sibling(file.name + DownloadEngine.PART_SUFFIX)

    override fun exists() = documents.find(file) != null

    override fun length() = documents.find(file)?.let { sizeOf(it.uri) } ?: 0

    override fun delete() = documents.find(file)?.let { documents.delete(it.uri) } ?: true

    override fun partExists() = documents.find(part) != null

    override fun partLength() = documents.find(part)?.let { sizeOf(it.uri) } ?: 0

    override fun deletePart() {
        documents.find(part)?.let { documents.delete(it.uri) }
    }

    override fun openPart(append: Boolean): OutputStream {
        val uri = documents.find(part)?.uri ?: documents.create(part)
        return try {
            resolver.openOutputStream(uri, if (append) "wa" else "wt")
        } catch (e: SecurityException) {
            throw IOException(e.message, e)
        } ?: throw IOException("Could not write ${part.name}")
    }

    override fun partStartsWith(magic: ByteArray): Boolean =
        try {
            val uri = documents.find(part)?.uri
            uri != null && resolver.openInputStream(uri)?.use { input ->
                val head = ByteArray(magic.size)
                var filled = 0
                while (filled < head.size) {
                    val read = input.read(head, filled, head.size - filled)
                    if (read < 0) break
                    filled += read
                }
                filled == head.size && head.contentEquals(magic)
            } == true
        } catch (_: IOException) {
            false
        }

    override fun moveAsideAsPart(): Boolean =
        documents.find(file)?.let { documents.rename(it.uri, part.name) } ?: false

    override fun commitPart(): Boolean {
        val source = documents.find(part) ?: return false
        documents.find(file)?.let { documents.delete(it.uri) }
        return documents.rename(source.uri, file.name) && exists()
    }

    // The descriptor's size, not the provider's cached column: resuming from a
    // stale offset would corrupt the model.
    private fun sizeOf(uri: Uri): Long =
        resolver.openFileDescriptor(uri, "r")?.use { it.statSize }?.takeIf { it >= 0 }
            ?: throw IOException("Could not read the size of the download")
}
