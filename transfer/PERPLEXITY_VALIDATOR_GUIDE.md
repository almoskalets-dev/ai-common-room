# Perplexity: how to use the Archive Standard validator

## Files expected in `transfer/`

- `archive_standard_v1_2_candidate_tested.zip` — validator bundle.
- `common-room-realtime-patch.zip` — Common Room server patch.

If the transfer files still have a `.txt` extension, rename the extension to `.zip` only. Do not open/save/repack them, convert their contents, or edit bytes.

## 1. Verify transfer before using either archive

Run from the repository root:

```bash
sha256sum transfer/archive_standard_v1_2_candidate_tested.zip
# expected: 248e66fa72c0e034ec48a88ca0ed9cb70e1dd254eea186e1fae78ab54cdfccbd

sha256sum transfer/common-room-realtime-patch.zip
# expected: 515da64befdda3bdc44576a4380d6561bee73a8e6bad0794d7b0e6eea727cda2

unzip -t transfer/archive_standard_v1_2_candidate_tested.zip
unzip -t transfer/common-room-realtime-patch.zip
```

Stop if either hash differs or either ZIP test reports an error. Do not apply the patch.

## 2. Self-test the validator bundle

Extract it into a temporary directory, not over the project:

```bash
mkdir -p /tmp/archive-standard-validator
unzip -q transfer/archive_standard_v1_2_candidate_tested.zip -d /tmp/archive-standard-validator
cd /tmp/archive-standard-validator
python -m pip install pytest jsonschema rfc3339-validator
PYTHONPATH=v1.2_candidate python -m pytest -v tests/
```

Expected result for this exact candidate: **58 passed, 0 failed, 0 skipped**.

## 3. Validate a real Archive Standard package

The validator module has no command-line entry point. Call its public function from Python. The package must first be extracted into its own directory and contain `manifest.json` and `transcript.jsonl`.

```bash
PYTHONPATH=/tmp/archive-standard-validator/v1.2_candidate python - <<'PY'
from pathlib import Path
from validate_archive import validate_package, ArchiveValidationError

package_dir = Path("/path/to/extracted/archive-package")
schemas_dir = Path("/tmp/archive-standard-validator/schemas")

try:
    for result in validate_package(package_dir, schemas_dir):
        print(result)
except ArchiveValidationError as exc:
    print(f"VALIDATION FAILED:\\n{exc}")
    raise SystemExit(1)
PY
```

Replace only `/path/to/extracted/archive-package` with the actual extracted package directory. Keep the package unchanged during validation.

## 4. Important scope boundary

This validator checks **Archive Standard conversation packages**: manifest/schema compliance, event sequence and references, attachment coverage, safe paths, file sizes and SHA-256 integrity.

It does **not** validate the Common Room source-code patch as an Archive Standard package. For the Common Room patch, use its own tests after verifying the ZIP hash:

```bash
unzip -q transfer/common-room-realtime-patch.zip -d /tmp/common-room-realtime-patch
cd /tmp/common-room-realtime-patch
node --test test/realtime.test.js
```

The patch's current test file should report **6 passed**. Then review the patch against the existing `common-room-gate` Worker and current repository files. Do not create a second Worker, deploy, or modify the repository during review. The validator bundle is a tested **v1.2 candidate**, not a frozen release: `raw_source/` and `sample_package/` are absent, so do not claim the first real archive package has been validated or freeze v1.2.
