param([ValidateSet('doctor', 'build', 'inspect')][string]$Action = 'build')
$ErrorActionPreference = 'Stop'
$taskApp = Split-Path -Parent $PSScriptRoot
$taskWorkspace = (Get-Item -LiteralPath $taskApp).Parent.Parent.FullName
if (-not (Test-Path -LiteralPath 'M:/')) {
    subst M: $taskWorkspace
}
if ((Get-Item -LiteralPath 'M:/AGENTS.md').Length -ne (Get-Item -LiteralPath "$taskWorkspace/AGENTS.md").Length) {
    throw 'M: does not refer to the expected workspace'
}
$env:IDF_TOOLS_PATH = 'M:/.tools/espressif'
$env:IDF_PATH = 'M:/.tools/esp-idf'
Remove-Item Env:GCC_EXEC_PREFIX -ErrorAction SilentlyContinue
$env:PATH = 'M:/.tools/host/Scripts;' + $env:PATH
$env:PYTHONUTF8 = '1'
$env:GIT_CONFIG_PARAMETERS = "'apply.ignoreWhitespace=change' " + $env:GIT_CONFIG_PARAMETERS
. 'M:/.tools/esp-idf/export.ps1' | Out-Null
$env:PYTHONPATH = Join-Path $taskApp 'tools/windows'
$taskRunner = Join-Path $taskWorkspace 'submodule/esp-mosaico-utils/mosaico-tools/skills/idf-low-noise-build/scripts/idf_low_noise_build.py'
python $taskRunner --project $taskApp --idf-path $env:IDF_PATH $Action
exit $LASTEXITCODE
