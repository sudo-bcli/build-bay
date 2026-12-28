#Requires -Version 7.2
# Run locally as the release owner. Never print or persist the unprotected key.
[CmdletBinding()]
param([switch]$Initialize, [string]$Directory)
$ErrorActionPreference = 'Stop'
if (!$IsWindows) {throw 'Signing requires Windows DPAPI.'}
$root = Split-Path -Parent $PSScriptRoot
$vault = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'BuildBaySigning'
$private = Join-Path $vault 'update-key.dpapi'
$public = Join-Path $root 'src-tauri/update-key.hex'
$scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
$script = Join-Path $PSScriptRoot 'update-signing.mjs'
if ($Initialize) {
    if ((Test-Path -LiteralPath $public) -or (Test-Path -LiteralPath $private)) {
        throw 'An update key already exists. Do not replace it.'
    }
    [IO.Directory]::CreateDirectory($vault) | Out-Null
    $pair = & $node $script init | ConvertFrom-Json
    if ($LASTEXITCODE -ne 0 -or $pair.public -cnotmatch '^[0-9a-f]{64}$') {throw 'Key generation failed.'}
    $secret = [Convert]::FromBase64String($pair.private)
    try {
        $protected = [Security.Cryptography.ProtectedData]::Protect($secret, $null, $scope)
        $out = [IO.File]::Open($private, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
        try { $out.Write($protected) } finally { $out.Dispose() }
        [IO.File]::WriteAllText($public, $pair.public + [char]10, [Text.Encoding]::ASCII)
    } finally { [Array]::Clear($secret, 0, $secret.Length) }
    return
}
if (!$Directory) { throw 'Pass -Directory with the folder containing the finished release ZIP.' }
$dir = (Resolve-Path -LiteralPath $Directory).Path
$secret = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($private), $null, $scope)
try {
    [Convert]::ToBase64String($secret) | & $node $script sign $dir
    if ($LASTEXITCODE -ne 0) { throw 'Release signing failed.' }
} finally { [Array]::Clear($secret, 0, $secret.Length) }
