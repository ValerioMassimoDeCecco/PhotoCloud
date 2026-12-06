package com.valerio.photocloud.zk

import java.util.Calendar
import java.util.Locale
import kotlin.math.abs
import kotlin.math.min

enum class ZkQuickFilter(val label: String) {
    ALL("Tutti"),
    FAVORITES("Preferiti"),
    PHOTOS("Foto"),
    VIDEOS("Video"),
    DOCUMENTS("Documenti")
}

data class ZkTagSummary(
    val tag: String,
    val count: Int
)

enum class ZkMemoryKind {
    ON_THIS_DAY,
    THIS_WEEK_YEARS,
    FAVORITES,
    RECENT_HIGHLIGHTS
}

data class ZkVaultMemory(
    val id: String,
    val kind: ZkMemoryKind,
    val title: String,
    val subtitle: String,
    val year: Int? = null,
    val yearsAgo: Int? = null,
    val coverItem: DecryptedZkItem,
    val items: List<DecryptedZkItem>
)

/**
 * Pure client-side logic for PhotoCloud v1.6.0 on Android:
 * - Encrypted tag & note normalization (100% aligned with Web /v2)
 * - Filename rename validation preserving extension if omitted
 * - Unified local search (#tag, notes, favorites, quick filter)
 * - Client-side "Ricordi" (Memories) engine computed strictly in RAM
 */
object ZkVaultMemoriesAndTags {
    const val MAX_ITEM_TAGS = 20
    const val MAX_TAG_LENGTH = 32
    const val MAX_NOTE_LENGTH = 500
    const val MAX_RENAME_LENGTH = 180

    private val italianShortMonths = arrayOf(
        "gen", "feb", "mar", "apr", "mag", "giu",
        "lug", "ago", "set", "ott", "nov", "dic"
    )

    fun normalizeTag(raw: String): String? {
        var cleaned = raw.trim()
            .trimStart('#')
            .replace(Regex("[\\u0000-\\u001f\\u007f,;]+"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()
            .lowercase(Locale.ROOT)
        if (cleaned.isEmpty()) return null
        if (cleaned.length > MAX_TAG_LENGTH) {
            cleaned = cleaned.substring(0, MAX_TAG_LENGTH).trim()
        }
        return cleaned.ifEmpty { null }
    }

    fun normalizeTagsList(rawTags: Iterable<String>): List<String> {
        val seen = LinkedHashSet<String>()
        for (raw in rawTags) {
            val norm = normalizeTag(raw) ?: continue
            seen.add(norm)
            if (seen.size >= MAX_ITEM_TAGS) break
        }
        return seen.toList()
    }

    fun parseTagsInput(raw: String): List<String> {
        if (raw.isBlank()) return emptyList()
        return normalizeTagsList(raw.split(',', ';', '\n'))
    }

    fun normalizeNotes(raw: String?): String? {
        if (raw == null) return null
        val cleaned = raw.replace("\r\n", "\n").trim()
        if (cleaned.isEmpty()) return null
        return if (cleaned.length > MAX_NOTE_LENGTH) {
            cleaned.substring(0, MAX_NOTE_LENGTH).trim()
        } else {
            cleaned
        }
    }

    fun validateRename(newNameRaw: String, originalName: String): Result<String> {
        val sanitized = newNameRaw
            .replace(Regex("[\\u0000-\\u001f\\u007f]"), "")
            .replace(Regex("[/\\\\]+"), " ")
            .trim()
        if (sanitized.isEmpty()) {
            return Result.failure(IllegalArgumentException("Inserisci un nome valido per il file."))
        }
        if (sanitized == "." || sanitized == "..") {
            return Result.failure(IllegalArgumentException("Nome file non consentito."))
        }

        val origDot = originalName.lastIndexOf('.')
        val origExt = if (origDot > 0 && origDot < originalName.length - 1) {
            originalName.substring(origDot)
        } else {
            ""
        }
        val newDot = sanitized.lastIndexOf('.')
        val hasNewExt = newDot > 0 && newDot < sanitized.length - 1 && (sanitized.length - newDot) <= 10
        val finalName = if (origExt.isNotEmpty() && !hasNewExt) "$sanitized$origExt" else sanitized
        if (finalName.length > MAX_RENAME_LENGTH) {
            return Result.failure(
                IllegalArgumentException("Il nome file non può superare $MAX_RENAME_LENGTH caratteri.")
            )
        }
        return Result.success(finalName)
    }

    fun collectTagSummaries(items: List<DecryptedZkItem>): List<ZkTagSummary> {
        val counts = HashMap<String, Int>()
        for (item in items) {
            if (item.serverItem.state != "active") continue
            for (tag in normalizeTagsList(item.meta.tags)) {
                counts[tag] = (counts[tag] ?: 0) + 1
            }
        }
        return counts.entries
            .map { ZkTagSummary(tag = it.key, count = it.value) }
            .sortedWith(compareByDescending<ZkTagSummary> { it.count }.thenBy { it.tag })
    }

    fun filterItems(
        items: List<DecryptedZkItem>,
        query: String,
        quickFilter: ZkQuickFilter,
        activeTag: String?
    ): List<DecryptedZkItem> {
        val normActiveTag = activeTag?.let { normalizeTag(it) }
        val rawTokens = query.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
        val explicitTags = mutableListOf<String>()
        val textTokens = mutableListOf<String>()
        var queryFavoritesOnly = false
        val favKeywords = setOf("preferiti", "preferite", "preferito", "preferita")

        for (tok in rawTokens) {
            if (tok.startsWith("#") && tok.length > 1) {
                normalizeTag(tok)?.let { explicitTags.add(it) }
            } else {
                val lower = tok.lowercase(Locale.ROOT)
                if (lower in favKeywords) {
                    queryFavoritesOnly = true
                } else {
                    textTokens.add(lower)
                }
            }
        }

        return items.filter { item ->
            if (quickFilter == ZkQuickFilter.FAVORITES && !item.meta.isFavorite) return@filter false
            if (quickFilter == ZkQuickFilter.PHOTOS && !item.isImage) return@filter false
            if (quickFilter == ZkQuickFilter.VIDEOS && !item.isVideo) return@filter false
            if (quickFilter == ZkQuickFilter.DOCUMENTS && (item.isImage || item.isVideo)) return@filter false
            if (queryFavoritesOnly && !item.meta.isFavorite) return@filter false

            val itemTags = normalizeTagsList(item.meta.tags)
            if (normActiveTag != null && normActiveTag !in itemTags) return@filter false
            for (wantedTag in explicitTags) {
                if (itemTags.none { it == wantedTag || it.contains(wantedTag) }) {
                    return@filter false
                }
            }

            if (textTokens.isNotEmpty()) {
                val haystack = buildString {
                    append(item.meta.name.lowercase(Locale.ROOT))
                    append(' ')
                    append(item.meta.mime.lowercase(Locale.ROOT))
                    item.meta.notes?.let {
                        append(' ')
                        append(it.lowercase(Locale.ROOT))
                    }
                    for (t in itemTags) {
                        append(' ')
                        append(t)
                    }
                }
                for (tok in textTokens) {
                    if (!haystack.contains(tok)) return@filter false
                }
            }

            true
        }
    }

    private fun effectiveTimestampMs(item: DecryptedZkItem): Long {
        val taken = item.meta.takenAt
        if (taken != null && taken > 0L) return taken
        if (item.meta.createdAt > 0L) return item.meta.createdAt
        return item.serverItem.createdAt
    }

    private fun formatCountLabel(count: Int): String {
        return if (count == 1) "1 scatto" else "$count scatti"
    }

    fun computeMemories(
        items: List<DecryptedZkItem>,
        nowMs: Long = System.currentTimeMillis()
    ): List<ZkVaultMemory> {
        val mediaItems = items
            .filter { it.serverItem.state == "active" && (it.isImage || it.isVideo) }
            .sortedByDescending { effectiveTimestampMs(it) }
        if (mediaItems.isEmpty()) return emptyList()

        val nowCal = Calendar.getInstance().apply { timeInMillis = nowMs }
        val nowYear = nowCal.get(Calendar.YEAR)
        val nowMonth = nowCal.get(Calendar.MONTH)
        val nowDay = nowCal.get(Calendar.DAY_OF_MONTH)
        val nowDoy = nowCal.get(Calendar.DAY_OF_YEAR)
        val isNowLeap = (nowYear % 4 == 0 && nowYear % 100 != 0) || nowYear % 400 == 0
        val dateLabel = "$nowDay ${italianShortMonths.getOrElse(nowMonth) { "" }}"

        val exactByYear = LinkedHashMap<Int, MutableList<DecryptedZkItem>>()
        val nearDays = mutableListOf<DecryptedZkItem>()
        val itemCal = Calendar.getInstance()

        for (item in mediaItems) {
            itemCal.timeInMillis = effectiveTimestampMs(item)
            val yr = itemCal.get(Calendar.YEAR)
            if (yr >= nowYear) continue
            val mo = itemCal.get(Calendar.MONTH)
            val dy = itemCal.get(Calendar.DAY_OF_MONTH)
            val isExact = (mo == nowMonth && dy == nowDay) ||
                (!isNowLeap && nowMonth == Calendar.FEBRUARY && nowDay == 28 && mo == Calendar.FEBRUARY && dy == 29)
            if (isExact) {
                exactByYear.getOrPut(yr) { mutableListOf() }.add(item)
            } else {
                val doy = itemCal.get(Calendar.DAY_OF_YEAR)
                val diff = abs(doy - nowDoy)
                val circularDist = min(diff, 365 - diff)
                if (circularDist <= 3) {
                    nearDays.add(item)
                }
            }
        }

        val memories = mutableListOf<ZkVaultMemory>()

        // 1. Exact "In questo giorno" anniversaries (newest year first, max 3)
        for (yr in exactByYear.keys.sortedDescending().take(3)) {
            val yrItems = exactByYear[yr] ?: continue
            val yearsAgo = nowYear - yr
            val cover = yrItems.firstOrNull { it.meta.isFavorite && it.isImage }
                ?: yrItems.firstOrNull { it.isImage }
                ?: yrItems.first()
            memories.add(
                ZkVaultMemory(
                    id = "on-this-day-$yr",
                    kind = ZkMemoryKind.ON_THIS_DAY,
                    title = if (yearsAgo == 1) "Un anno fa" else "$yearsAgo anni fa",
                    subtitle = "$dateLabel $yr · ${formatCountLabel(yrItems.size)}",
                    year = yr,
                    yearsAgo = yearsAgo,
                    coverItem = cover,
                    items = yrItems
                )
            )
        }

        // 2. ±3 days across past years if no exact-day anniversary exists
        if (memories.isEmpty() && nearDays.isNotEmpty()) {
            val cover = nearDays.firstOrNull { it.meta.isFavorite && it.isImage }
                ?: nearDays.firstOrNull { it.isImage }
                ?: nearDays.first()
            memories.add(
                ZkVaultMemory(
                    id = "this-week-years-$nowYear",
                    kind = ZkMemoryKind.THIS_WEEK_YEARS,
                    title = "In questi giorni negli anni",
                    subtitle = "Intorno al $dateLabel · ${formatCountLabel(nearDays.size)}",
                    coverItem = cover,
                    items = nearDays.take(24)
                )
            )
        }

        // 3. Favorites highlight (>= 2 favorite media items)
        val favMedia = mediaItems.filter { it.meta.isFavorite }
        if (favMedia.size >= 2) {
            val cover = favMedia.firstOrNull { it.isImage } ?: favMedia.first()
            memories.add(
                ZkVaultMemory(
                    id = "favorites-highlight",
                    kind = ZkMemoryKind.FAVORITES,
                    title = "I tuoi preferiti",
                    subtitle = formatCountLabel(favMedia.size),
                    coverItem = cover,
                    items = favMedia.take(30)
                )
            )
        }

        // 4. Recent highlights fallback for young vaults
        val hasAnniversary = memories.any {
            it.kind == ZkMemoryKind.ON_THIS_DAY || it.kind == ZkMemoryKind.THIS_WEEK_YEARS
        }
        if (!hasAnniversary && mediaItems.size >= 2) {
            val recent = mediaItems.take(12)
            val cover = recent.firstOrNull { it.isImage } ?: recent.first()
            memories.add(
                ZkVaultMemory(
                    id = "recent-highlights",
                    kind = ZkMemoryKind.RECENT_HIGHLIGHTS,
                    title = "Momenti recenti",
                    subtitle = formatCountLabel(recent.size),
                    coverItem = cover,
                    items = recent
                )
            )
        }

        return memories.take(4)
    }
}
