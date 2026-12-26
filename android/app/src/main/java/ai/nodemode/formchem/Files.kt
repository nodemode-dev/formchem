package ai.nodemode.formchem

import android.content.ContentResolver
import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.io.OutputStream

object Files {
    private const val NAME_MAX = 120
    private const val SIZE_MAX = 1L shl 30
    private const val TEXT_MAX = 64L shl 20
    private val windowReads = listOf(".mol", ".mdl", ".sdf", ".sd", ".smi", ".smiles", ".cxsmi", ".cxsmiles")
    private val unsafe = Regex("[^A-Za-z0-9 ._()-]")
    private val known = listOf(
        ".fchem", ".fcdb", ".mol", ".mdl", ".sdf", ".sd", ".rxn", ".rdf", ".rd", ".smi", ".smiles", ".cxsmi", ".cxsmiles",
        ".sma", ".smarts", ".inchi", ".cml", ".cdxml", ".cdx", ".pdb", ".ent", ".cif", ".mmcif", ".jdx", ".dx", ".jcamp",
    )
    private val byType = mapOf(
        "application/x-formchem" to ".fchem",
        "application/x-formchem-database" to ".fcdb",
        "chemical/x-mdl-molfile" to ".mol",
        "chemical/x-mdl-sdfile" to ".sdf",
        "chemical/x-mdl-rxnfile" to ".rxn",
        "chemical/x-daylight-smiles" to ".smi",
        "chemical/x-cml" to ".cml",
        "chemical/x-cdx" to ".cdx",
        "chemical/x-cdxml" to ".cdxml",
        "chemical/x-pdb" to ".pdb",
        "chemical/x-cif" to ".cif",
        "chemical/x-mmcif" to ".mmcif",
        "chemical/x-jcamp-dx" to ".jdx",
    )

    fun home(context: Context): File = context.filesDir.canonicalFile

    fun data(context: Context): File = File(home(context), "FormChem").canonicalFile

    fun inside(context: Context, path: String): File? {
        val file = runCatching { File(path).canonicalFile }.getOrNull() ?: return null
        val root = data(context)
        return file.takeIf { it.isFile && it.path.startsWith(root.path + File.separator) }
    }

    fun insideFolder(context: Context, path: String): File? {
        val folder = runCatching { File(path).canonicalFile }.getOrNull() ?: return null
        return folder.takeIf { it.isDirectory && it.path.startsWith(data(context).path + File.separator) }
    }

    fun readText(context: Context, path: String): String? {
        val file = inside(context, path) ?: return null
        if (windowReads.none { file.name.lowercase().endsWith(it) } || file.length() > TEXT_MAX) return null
        return runCatching { file.readText(Charsets.UTF_8) }.getOrNull()
    }

    fun displayName(context: Context, uri: Uri): String? = runCatching {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) cursor.getString(0) else null
        }
    }.getOrNull() ?: uri.lastPathSegment?.substringAfterLast('/')

    private fun copyCapped(input: InputStream, out: OutputStream): Boolean {
        val buffer = ByteArray(64 * 1024)
        var total = 0L
        while (true) {
            val n = input.read(buffer)
            if (n < 0) return true
            total += n
            if (total > SIZE_MAX) return false
            out.write(buffer, 0, n)
        }
    }

    fun bringIn(context: Context, uri: Uri): File? = runCatching {
        if (uri.scheme != ContentResolver.SCHEME_CONTENT) return null
        val given = displayName(context, uri)?.let { unsafe.replace(it, "_").trim('.', ' ') }.orEmpty().take(NAME_MAX)
        val type = context.contentResolver.getType(uri)?.lowercase()
        val name = when {
            known.any { given.lowercase().endsWith(it) } -> given
            byType[type] != null -> given.ifEmpty { "Structure" } + byType[type]
            else -> return null
        }
        val inbox = File(data(context), "Inbox").apply { mkdirs() }
        val stem = name.substringBeforeLast('.')
        val ext = name.substringAfterLast('.')
        var target = File(inbox, name)
        var n = 2
        while (target.exists()) target = File(inbox, "$stem ($n).$ext").also { n++ }
        val kept = try {
            context.contentResolver.openInputStream(uri)?.use { input -> FileOutputStream(target).use { copyCapped(input, it) } } == true
        } catch (e: Exception) {
            false
        }
        if (!kept) {
            target.delete()
            return null
        }
        target
    }.getOrNull()

    fun copyOut(context: Context, file: File, uri: Uri): Boolean = runCatching {
        context.contentResolver.openOutputStream(uri, "wt")?.use { out -> FileInputStream(file).use { it.copyTo(out) } } != null
    }.getOrDefault(false)

    class Copied(val done: Int, val of: Int, val name: String)

    fun copyTree(context: Context, from: File, tree: Uri): Copied {
        val of = from.walkTopDown().count { it.isFile }
        val resolver = context.contentResolver
        val top = runCatching {
            val root = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
            DocumentsContract.createDocument(resolver, root, DocumentsContract.Document.MIME_TYPE_DIR, freeName(from.name, childNames(context, tree)))
        }.getOrNull() ?: return Copied(0, of, from.name)
        var done = 0
        fun into(folder: File, parent: Uri) {
            for (child in folder.listFiles().orEmpty().sortedBy { it.name }) {
                val mime = if (child.isDirectory) DocumentsContract.Document.MIME_TYPE_DIR else mimeOf(child.name)
                val made = runCatching { DocumentsContract.createDocument(resolver, parent, mime, child.name) }.getOrNull() ?: continue
                if (child.isDirectory) into(child, made) else if (copyOut(context, child, made)) done++
            }
        }
        into(from, top)
        return Copied(done, of, displayName(context, top) ?: from.name)
    }

    fun mimeOf(name: String): String =
        MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase()) ?: "application/octet-stream"

    private fun childNames(context: Context, tree: Uri): Set<String> = runCatching {
        val children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
        context.contentResolver.query(children, arrayOf(DocumentsContract.Document.COLUMN_DISPLAY_NAME), null, null, null)?.use { cursor ->
            generateSequence { if (cursor.moveToNext()) cursor.getString(0).orEmpty() else null }.map { it.lowercase() }.toSet()
        }
    }.getOrNull().orEmpty()

    private fun freeName(name: String, taken: Set<String>): String {
        var free = name
        var n = 2
        while (free.lowercase() in taken) free = "$name (${n++})"
        return free
    }
}
