package com.pocketpal.download

import android.content.Context
import com.pocketpal.modelfolders.SafDownloadTarget
import com.pocketpal.modelfolders.SafLocation
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.OutputStream
import java.io.RandomAccessFile

/** Where a download lands: the finished file and the `.part` next to it. */
interface DownloadTarget {
    fun exists(): Boolean
    fun length(): Long
    fun delete(): Boolean
    fun partExists(): Boolean

    /** 0 when there is no partial download. */
    fun partLength(): Long
    fun deletePart()
    fun openPart(append: Boolean): OutputStream
    fun partStartsWith(magic: ByteArray): Boolean

    /** Turns an unfinished file written in place into the partial download. */
    fun moveAsideAsPart(): Boolean

    /** Publishes the finished partial download under the final name. */
    fun commitPart(): Boolean
}

fun interface DownloadTargets {
    fun forDestination(destination: String): DownloadTarget
}

fun downloadTargets(context: Context) = DownloadTargets { destination ->
    if (SafLocation.isSaf(destination)) {
        SafDownloadTarget(context.contentResolver, destination)
    } else {
        FileDownloadTarget(destination)
    }
}

class FileDownloadTarget(
    destination: String,
    private val open: (File, Boolean) -> OutputStream = { file, append -> FileOutputStream(file, append) },
) : DownloadTarget {
    private val file = File(destination)
    private val part = File(destination + DownloadEngine.PART_SUFFIX)

    override fun exists() = file.exists()
    override fun length() = file.length()
    override fun delete() = file.delete()
    override fun partExists() = part.exists()
    override fun partLength() = if (part.exists()) part.length() else 0
    override fun deletePart() {
        part.delete()
    }
    override fun openPart(append: Boolean) = open(part, append)
    override fun partStartsWith(magic: ByteArray): Boolean =
        try {
            val head = ByteArray(magic.size)
            RandomAccessFile(part, "r").use { it.readFully(head) }
            head.contentEquals(magic)
        } catch (_: IOException) {
            false
        }
    override fun moveAsideAsPart() = file.renameTo(part)
    override fun commitPart() = part.renameTo(file)
}
