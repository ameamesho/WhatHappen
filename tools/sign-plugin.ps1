#Requires -Version 7.0
param([Parameter(Mandatory)][ValidatePattern('^[a-f0-9]{64}$')][string]$Digest)
$ErrorActionPreference = 'Stop'
# Never generate a replacement key silently. The public key is pinned in released builds.
$key = [Security.Cryptography.CngKey]::Open('WhatHappen.Plugin.Release.v1')
try {
    $signer = [Security.Cryptography.ECDsaCng]::new($key)
    try {
        $bytes = [Convert]::FromHexString($Digest)
        [Convert]::ToBase64String($signer.SignHash($bytes, [Security.Cryptography.DSASignatureFormat]::IeeeP1363FixedFieldConcatenation))
    } finally { $signer.Dispose() }
} finally { $key.Dispose() }
