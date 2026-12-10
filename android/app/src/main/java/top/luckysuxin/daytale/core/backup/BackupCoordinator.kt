package top.luckysuxin.daytale.core.backup

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import top.luckysuxin.daytale.core.db.BackupState
import top.luckysuxin.daytale.core.db.MomentDao
import top.luckysuxin.daytale.core.db.MomentRecord
import top.luckysuxin.daytale.core.db.PhotoRef
import top.luckysuxin.daytale.core.support.DayFormat
import top.luckysuxin.daytale.core.support.TextLimit

/**
 * One moment's backup, start to finish (`Technical-Spec §9.2`): draft, prepare,
 * intents, serial PUTs, complete, publish. Serial on purpose — a village
 * connection does better with one stream than thirty.
 */
class BackupCoordinator(
    private val dao: MomentDao,
    private val service: BackupService,
    private val normalizer: ImageNormalizer,
) {

    data class Progress(val localId: String, val done: Int, val total: Int, val phase: Phase) {
        enum class Phase { PREPARING, UPLOADING, PUBLISHING }
    }

    private val _progress = MutableStateFlow<Progress?>(null)
    val progress: StateFlow<Progress?> = _progress.asStateFlow()

    private val _lastError = MutableStateFlow<String?>(null)
    val lastError: StateFlow<String?> = _lastError.asStateFlow()

    /**
     * Backs up whatever is not DONE yet. Returns the number of photos that
     * failed; publishing still happens so the successful ones become visible.
     */
    suspend fun backup(localId: String): Int {
        val record = dao.moment(localId) ?: return 0
        _lastError.value = null

        val pending = dao.refsOfOnce(localId).filter { it.backupState != BackupState.DONE }

        var remoteId = record.remoteMomentId
        if (remoteId == null) {
            _progress.value = Progress(localId, 0, 0, Progress.Phase.PREPARING)
            remoteId = runCatching {
                // The server validates the draft against 16 / 200 display units
                // and a real `YYYY-MM-DD`. A record made before the forms clipped
                // their fields can be over budget, and a rejected draft fails the
                // same way on every retry — 请检查填写的内容。 forever — so the
                // payload is brought inside the schema here instead of stranding
                // that moment.
                service.createDraft(
                    record.albumId,
                    draftTitle(record),
                    draftEventDate(record),
                    record.details
                        ?.trim()
                        ?.takeIf { it.isNotEmpty() }
                        ?.let { TextLimit.truncate(it, TextLimit.descriptionUnits) },
                )
            }.getOrElse { error ->
                _lastError.value = error.message ?: "无法创建云端草稿"
                _progress.value = null
                // A draft that never opens is a failure, not a no-op. Reporting
                // zero made the pump treat the moment as finished and re-enter it
                // immediately — 正在备份 flickering over a bar that never moved.
                return pending.size.coerceAtLeast(1)
            }
            dao.setRemoteMomentId(localId, remoteId)
        }

        if (pending.isEmpty()) {
            val published = runCatching { service.publish(remoteId) }
            published.onFailure { _lastError.value = it.message ?: "发布失败" }
            _progress.value = null
            return if (published.isSuccess) 0 else 1
        }

        _progress.value = Progress(localId, 0, pending.size, Progress.Phase.PREPARING)
        var failed = 0

        // The server accepts at most 30 files per intent call, so a long moment
        // is uploaded in rounds.
        val rounds = pending.chunked(MAX_FILES_PER_INTENT)
        for (round in rounds) {
            val prepared = mutableListOf<Pair<PhotoRef, ImageNormalizer.Prepared>>()
            for ((offset, ref) in round.withIndex()) {
                val result = runCatching { normalizer.prepare(ref, ref.sortIndex) }
                result.onSuccess { prepared += ref to it }
                    .onFailure {
                        failed++
                        dao.setBackupState(ref.refId, BackupState.FAILED, "读取失败")
                    }
                _progress.value = Progress(
                    localId,
                    offset + 1,
                    pending.size,
                    Progress.Phase.PREPARING,
                )
            }
            if (prepared.isEmpty()) continue

            val intents = runCatching {
                service.uploadIntents(
                    remoteId,
                    prepared.map { (ref, file) ->
                        UploadFileSpec(
                            clientId = ref.refId,
                            filename = file.filename,
                            mimeType = file.mimeType,
                            size = file.bytes.length(),
                            width = file.width,
                            height = file.height,
                            thumbnail = file.thumbnail?.let {
                                ThumbSpec(
                                    mimeType = "image/jpeg",
                                    size = it.length(),
                                    width = file.thumbnailWidth,
                                    height = file.thumbnailHeight,
                                )
                            },
                        )
                    },
                )
            }.getOrElse { error ->
                prepared.forEach { normalizer.discard(it.second) }
                _lastError.value = error.message ?: "无法创建上传任务"
                _progress.value = null
                return failed + prepared.size
            }

            val byClient = intents.associateBy { it.clientId }
            var done = 0
            for ((ref, file) in prepared) {
                val intent = byClient[ref.refId]
                if (intent == null) {
                    failed++
                    dao.setBackupState(ref.refId, BackupState.FAILED, "服务端未接受这张照片")
                    normalizer.discard(file)
                    continue
                }
                dao.setBackupState(ref.refId, BackupState.UPLOADING)
                _progress.value = Progress(localId, done, pending.size, Progress.Phase.UPLOADING)
                val uploaded = runCatching {
                    withContext(Dispatchers.IO) {
                        service.put(
                            intent.assetId,
                            "original",
                            intent.originalUploadUrl,
                            file.bytes,
                            file.mimeType,
                        )
                        val thumb = file.thumbnail
                        if (thumb != null) {
                            service.put(
                                intent.assetId,
                                "thumbnail",
                                intent.thumbnailUploadUrl,
                                thumb,
                                "image/jpeg",
                            )
                        }
                        service.complete(intent.assetId)
                    }
                }
                uploaded.onSuccess {
                    dao.markBackedUp(ref.refId, intent.assetId)
                    normalizer.discard(file)
                    done++
                }.onFailure { error ->
                    failed++
                    dao.setBackupState(
                        ref.refId,
                        BackupState.FAILED,
                        error.message ?: "上传失败",
                    )
                    // Staging survives a failure: the retry reuses those bytes.
                }
            }
        }

        // Nothing landed and there was nothing there before: publishing now would
        // hand the user an empty moment in the cloud (server answers 409 to that,
        // but on the web it is invisible). Keep the draft and the reason instead.
        if (failed > 0 && dao.doneCount(localId) == 0) {
            _lastError.value = _lastError.value ?: "照片没有上传成功，稍后重试"
            _progress.value = null
            return failed
        }

        _progress.value = Progress(localId, pending.size, pending.size, Progress.Phase.PUBLISHING)
        val published = runCatching { service.publish(remoteId) }
        published.onFailure { _lastError.value = it.message ?: "发布失败" }
        _progress.value = null
        // Photos may all be up while publish still failed: that is a failed run
        // too, otherwise the moment stays pending and the pump keeps at it.
        return if (published.isFailure) failed.coerceAtLeast(1) else failed
    }

    /** `momentTitleSchema` trims, refuses blank and caps at 16 units. */
    private fun draftTitle(record: MomentRecord): String =
        TextLimit.truncate(record.title.trim(), TextLimit.titleUnits)
            .ifEmpty { UNTITLED }

    /** `eventDateSchema` wants a real calendar day, not just the shape of one. */
    private fun draftEventDate(record: MomentRecord): String {
        val day = record.eventDate
        val millis = DayFormat.toMillis(day)
        return if (millis != null && DayFormat.of(millis) == day) day
        else DayFormat.of(record.createdAt)
    }

    private companion object {
        const val MAX_FILES_PER_INTENT = 30

        /** A draft needs a name; an old blank record still deserves a backup. */
        const val UNTITLED = "未命名瞬间"
    }
}
