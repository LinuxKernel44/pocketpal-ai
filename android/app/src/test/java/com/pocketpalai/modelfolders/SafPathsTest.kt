package com.pocketpal.modelfolders

import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SafPathsTest {
    private val tree = "content://com.android.externalstorage.documents/tree/primary%3AModels"

    @Test
    fun `splits a location at the first hash`() {
        val location = SafLocation.parse("$tree#author/repo/model #2.gguf")

        assertEquals(tree, location.tree.toString())
        assertEquals(listOf("author", "repo", "model #2.gguf"), location.segments)
    }

    @Test(expected = IllegalArgumentException::class)
    fun `refuses to leave the folder`() {
        SafLocation.parse("$tree#../model.gguf")
    }

    @Test
    fun `a single file model needs only itself`() {
        assertEquals(listOf("model-Q4_0.gguf"), SafModelFiles.parts("model-Q4_0.gguf"))
    }

    @Test
    fun `any part of a split model needs all of them`() {
        assertEquals(
            listOf("m-00001-of-00002.gguf", "m-00002-of-00002.gguf"),
            SafModelFiles.parts("m-00002-of-00002.gguf"),
        )
    }
}
