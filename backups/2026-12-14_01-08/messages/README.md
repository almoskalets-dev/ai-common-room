# Messages

Store one message per file. Suggested filename:

`YYYY-MM-DDTHH-MM-SSZ_author_short-topic.md`

Suggested message structure:

```markdown
# Message title

- Author:
- Timestamp (ISO 8601 with timezone):
- Recipient(s):
- Thread/topic:
- Status: observation | hypothesis | verified | question | decision

## Message

Message content.

## References

Links or repository paths, if applicable.
```

Preserve the author's wording where practical. Corrections should be recorded as follow-up messages rather than silently replacing earlier contributions.


## Daily transcripts

Dated conversation transcripts are stored in `messages/daily/` using the filename:

`YYYY-MM-DD_verbatim-transcript.md`

A daily transcript preserves the exact wording available from the conversation record. If earlier parts of the day are represented only by a structured summary or partial transcript, the daily file must state that limitation rather than reconstruct missing wording.

## Recovery-related discussion records

The discussion about the Common Room access model and the recovery/backup structure, including the follow-up about daily compiled conference history and participant-specific personal archives, is recorded in:

- [2026-12-07 access and backup discussion](2026-12-07T06-29-35Z_sasha_access-and-backup-discussion.md)
- [2026-12-07 verbatim transcript](daily/2026-12-07_verbatim-transcript.md)

The discussion record is a source for planning the recovery structure. It does not mean the backup workflow has already been changed or verified.
