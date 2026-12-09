param(
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]]$PassThruArgs
)

$ScriptPath = Join-Path $PSScriptRoot "install.mjs"
node $ScriptPath @PassThruArgs
exit $LASTEXITCODE
