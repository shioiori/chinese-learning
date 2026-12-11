# Build APK debug của app Android theo dõi: .\build-apk.ps1  → app\build\outputs\apk\debug\app-debug.apk
# Cần JDK 17 (vd Microsoft OpenJDK: winget install Microsoft.OpenJDK.17) và Android SDK (local.properties: sdk.dir=...).
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

if (-not $env:JAVA_HOME) {
  $jdk = Get-ChildItem "C:\Program Files\Microsoft" -Directory -Filter "jdk-17*" -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $jdk) { throw "Không tìm thấy JDK 17. Cài: winget install Microsoft.OpenJDK.17, hoặc đặt JAVA_HOME." }
  $env:JAVA_HOME = $jdk.FullName
}
$env:Path = "$env:JAVA_HOME\bin;$env:Path"

if (-not (Test-Path local.properties)) {
  $sdk = "$env:LOCALAPPDATA\Android\Sdk"
  if (-not (Test-Path $sdk)) { throw "Không tìm thấy Android SDK. Tạo local.properties với sdk.dir=..." }
  Set-Content -Encoding ascii local.properties "sdk.dir=$($sdk -replace '\\','/')"
}

# Tên user Windows có dấu cách làm Java không tạo được socket nội bộ ("Unable to establish loopback connection"):
# đặt thư mục socket tạm sang đường dẫn không có dấu cách.
$tmp = Join-Path $PSScriptRoot ".gradle\sock"
New-Item -ItemType Directory -Force $tmp | Out-Null
$env:JAVA_TOOL_OPTIONS = "-Djdk.net.unixdomain.tmpdir=$tmp"

.\gradlew.bat testDebugUnitTest assembleDebug --no-daemon
Write-Host "APK: $PSScriptRoot\app\build\outputs\apk\debug\app-debug.apk"
