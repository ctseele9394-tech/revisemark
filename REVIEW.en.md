# Independent review

[Quick start](README.en.md) · Use a separate process that can independently check the artifact and protect evidence. Disable any earlier binding before switching tasks. Work with one trusted local writer.

## Example

Run these commands in the extracted root. The bundled receipt is a fixture for the unmodified sample only.

    DIR=$(mktemp -d)
    cp sample/* "$DIR/"
    node lint.cjs enable "$DIR" assist 7f2c700fdc475c75841bc7074c999aeb8f32adf5e77b83640070e5dae9bd8ac1
    node lint.cjs gate "$DIR" e96371cd0583fb0ac7c1110856c5451be23c098f6681eee2c5387bba9cf0cde3 7f2c700fdc475c75841bc7074c999aeb8f32adf5e77b83640070e5dae9bd8ac1

Expect acceptance for the sample. Edit guide.txt in the copy and run check. Expect conflict with review_pending. Repeat gate and expect rejection. Finish with node lint.cjs disable "$DIR".

## Bind one task

    node lint.cjs enable DIR [assist|report|repair] [BASE_RECEIPT_SHA|-] [FACT_SHA]
    node lint.cjs gate DIR POLICY_SHA RECEIPT_SHA [FACT_SHA]

Use sample/policy.json for the exact scope, artifact filename and up to 31 required checks. Use UTF-8 JSON, no duplicate keys, at most 64 KiB per input. The artifact is one local regular file up to 8 MiB. An independent reviewer supplies receipt.json with the same scope, SHA-256 of the exact artifact, verdicts pass / fail / pending and review confirmed / pending / rejected. Use lowercase SHA-256 digests of raw bytes throughout.

Default assist sends compact reminders. Report shows warnings only. For authorized edits pass the trusted previous receipt digest at enable. The original file and receipt must agree. If only the artifact digest changes, the new draft awaits review. Replacing the receipt triggers anchor:changed in check. The gate evaluates a new independent receipt against separately protected pins. Exit 0 from check only means the supplied records agree. Exit 1 indicates a conflict or missing evidence. Exit 2 indicates a configuration or runtime problem.

Use repair only for authorized final verification with no editing baseline. A continuous session with only an artifact digest conflict and otherwise complete evidence can request at most one extra Stop continuation per binding across sessions. The host can decline it. Never edit evidence, undo requested edits or rebind to gain another attempt.

## Optional fact reminder

An independent reviewer verifies the source and fixes facts.json before binding. Use the exact policy scope, a short versioned subject (1–24 ASCII characters, same alphabet as a filename), event simulation / isolated / production / review, cases from 1 to 999999, outcome pass / fail / unknown and sourceSha256 for the original source. Pass a dash in place of the baseline if needed.

    {"scope":{…},"subject":"Manual-v2","event":"isolated","cases":5,"outcome":"pass","sourceSha256":"…"}

Replace both placeholders. A facts digest is mandatory at gate when enabled. The reference does not prove authenticity, freshness or semantic accuracy. Recheck changed facts before rebinding.

## Release boundary

A trusted external caller must enforce the gate and provide protected policy and optional fact digests fixed in advance, plus a receipt digest after independent review. Never derive approval from unchecked candidate files. Require exit 0 and accepted=true. Deliver only the immutable bytes matching the returned digest. Never reopen a mutable path to deliver it. The gate cannot verify reviewer identity, prevent bypass, or stop tampering by the same user. Stop alone cannot enforce delivery.

The 0.2.1 engine remains available via node plugins/project-lint/engine/bin/project-lint.cjs --stdio. No automatic MCP registration.
