package com.pocketpal.modelfolders

import android.content.ContentResolver
import android.os.ParcelFileDescriptor
import android.system.Os
import java.io.File
import java.io.IOException
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Makes folder files readable by llama.cpp, which only takes paths.
 *
 * Android refuses to reopen a granted file through /proc/self/fd, so the path
 * handed out is a symlink named like the real file and pointing at
 * /proc/self/fd/N. The llama.rn patch recognises it and duplicates the
 * descriptor. The real name matters: split models find their other parts by it.
 */
class SafModelFiles(
    private val resolver: ContentResolver,
    private val directory: File,
) {
    data class Opened(val handle: String, val path: String, val uri: String)

    private val open = ConcurrentHashMap<String, List<ParcelFileDescriptor>>()
    private val documents = SafDocuments(resolver)

    init {
        // Links left by a previous process point at descriptors that are gone.
        directory.deleteRecursively()
    }

    fun open(location: SafLocation): Opened {
        val handle = UUID.randomUUID().toString()
        val folder = File(directory, handle)
        val descriptors = mutableListOf<ParcelFileDescriptor>()
        try {
            if (!folder.mkdirs()) throw IOException("Could not prepare $folder")
            var firstUri: String? = null
            var requested: String? = null
            for (part in parts(location.name)) {
                val partLocation = location.sibling(part)
                val entry = documents.find(partLocation) ?: throw IOException("$part was not found in the folder")
                val descriptor = resolver.openFileDescriptor(entry.uri, "r")
                    ?: throw IOException("Could not open $part")
                descriptors += descriptor
                if (descriptor.statSize < 0) throw IOException("$part is not stored on this device")
                val link = File(folder, part)
                Os.symlink("/proc/self/fd/${descriptor.fd}", link.absolutePath)
                if (part == location.name) {
                    requested = link.absolutePath
                    firstUri = entry.uri.toString()
                }
            }
            open[handle] = descriptors
            return Opened(handle, requested!!, firstUri!!)
        } catch (e: Exception) {
            descriptors.forEach { closeQuietly(it) }
            folder.deleteRecursively()
            throw e
        }
    }

    fun close(handle: String) {
        // A symlink is removed, never its target.
        File(directory, handle).listFiles()?.forEach { it.delete() }
        File(directory, handle).delete()
        open.remove(handle)?.forEach { closeQuietly(it) }
    }

    private fun closeQuietly(descriptor: ParcelFileDescriptor) {
        try {
            descriptor.close()
        } catch (_: IOException) {
        }
    }

    companion object {
        private val SPLIT = Regex("""(.*)-(\d{5})-of-(\d{5})\.gguf""", RegexOption.IGNORE_CASE)

        /** Every file a model needs, given any one of its names. */
        fun parts(name: String): List<String> {
            val match = SPLIT.matchEntire(name) ?: return listOf(name)
            val (prefix, _, total) = match.destructured
            val extension = name.substring(name.length - ".gguf".length)
            return (1..total.toInt()).map { "%s-%05d-of-%s%s".format(prefix, it, total, extension) }
        }
    }
}
