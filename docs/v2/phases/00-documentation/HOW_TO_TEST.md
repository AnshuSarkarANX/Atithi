# Phase 00 · how to test

1. From repository root run the following read-only PowerShell checks. Expect 12 top-level guides, 18 phase folders, 108 phase records, no missing files or local links and no V1 differences.

```powershell
(Get-ChildItem docs/v2 -File).Count
$phases = Get-ChildItem docs/v2/phases -Directory
$phases.Count
(Get-ChildItem docs/v2/phases -Recurse -File).Count
foreach ($phase in $phases) {
  foreach ($name in 'PLAN','IMPLEMENTATION','TEST_CASES','HOW_TO_TEST','ERROR_HANDLING','REVIEW') {
    if (!(Test-Path (Join-Path $phase.FullName "$name.md"))) { throw "$phase missing $name" }
  }
}
Get-ChildItem docs/v2 -Recurse -Filter *.md | ForEach-Object {
  $file = $_
  foreach ($link in [regex]::Matches((Get-Content $file.FullName -Raw), '\]\((?!https?://)([^)]+)\)')) {
    $target = Join-Path $file.DirectoryName $link.Groups[1].Value
    if (!(Test-Path -LiteralPath $target)) { throw "Broken link in $file to $target" }
  }
}
git diff HEAD --exit-code -- docs/REQUIREMENTS.md docs/PROGRESS.md
git status --short
```

2. Start from [handover](../../HANDOVER.md). Confirm review pending and Phase 01 requires explicit approval. Follow roadmap links to a future phase and verify its cases are unexecuted.
3. Trace five adults in two rooms, 70% completion, paused listing and the two dashboard screens through requirements and rules.
4. Follow [gate instructions](../../TEST_PLAN.md) against dedicated development infrastructure.
