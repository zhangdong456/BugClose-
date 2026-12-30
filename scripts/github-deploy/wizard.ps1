param([Parameter(Mandatory=$true)][ValidateSet('Install','Auto','Manage')][string]$Mode)
$ErrorActionPreference = 'Stop'
if ($Mode -ne 'Auto') { [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false) }
$homeDir = 'C:\Program Files\BugCloseGitHubUpdater'
$task = 'BugClose-GitHub-Update'
$node = 'C:\Program Files\nodejs\node.exe'
$psExe = Join-Path $PSHOME 'powershell.exe'

function Test-NodeRuntime {
    if (!(Test-Path -LiteralPath $node -PathType Leaf)) { throw "找不到 $node，请先安装 Node.js 18 或更高版本的系统级安装包。" }
    & $node -e 'process.exit(Number(process.versions.node.split(String.fromCharCode(46))[0])>=18 ? 0 : 1)'
    if ($LASTEXITCODE -ne 0) { throw '需要 Node.js 18 或更高版本' }
}

$admin = [Security.Principal.WindowsPrincipal]::new([Security.Principal.WindowsIdentity]::GetCurrent())
if (!$admin.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    if ($Mode -eq 'Auto') { throw '需要计划任务账户权限' }
    $params = '-NoProfile -ExecutionPolicy Bypass -File "' + $PSCommandPath + '" -Mode ' + $Mode
    $child = Start-Process -FilePath $psExe -Verb RunAs -ArgumentList $params -Wait -PassThru
    exit $child.ExitCode
}
function Install-Updater {
    Write-Host '=== 1/3  检查 C:\bugtracker 和 BugTrackerApp ==='
    Test-NodeRuntime
    if (!(Test-Path -LiteralPath 'C:\bugtracker\server\src\index.js')) { throw '未找到 C:\bugtracker 部署' }
    if ((Get-Service -Name BugTrackerApp).Status -ne 'Running') { throw '请先启动 BugTrackerApp' }
    $others = Get-ScheduledTask -TaskName 'BugClose-*-Update' -ErrorAction SilentlyContinue |
        Where-Object { $_.TaskName -ne $task -and $_.State -ne 'Disabled' }
    if ($others) { throw '存在其他 BugClose 更新任务，请先暂停，避免同时部署。' }
    Write-Host '=== 2/3  检查发布来源 ==='
    Write-Host '仓库  zhangdong456/BugClose-   无需登录，仅读取公开发布'
    $fingerprint = (Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $PSScriptRoot 'publisher.pem')).Hash
    Write-Host "发布公钥 SHA-256  $fingerprint"
    $port = (Read-Host '本机 Node HTTP 监听端口，回车默认 80').Trim()
    if (!$port) { $port = '80' }
    if ($port -notmatch '^[0-9]{1,5}$' -or [int]$port -lt 1 -or [int]$port -gt 65535) { throw '端口不正确' }
    Write-Host '=== 3/3  安装 ==='
    Write-Host '将注册 SYSTEM 计划任务，每两分钟检查一次，自动安装经过签名验证的正式版。'
    if ((Read-Host '确认安装请输入 INSTALL') -cne 'INSTALL') { return }
    if (Test-Path -LiteralPath $homeDir) {
        if ((Get-Item -LiteralPath $homeDir -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw '安装路径不能是链接' }
    } else {
        New-Item -ItemType Directory -Path $homeDir | Out-Null
    }
    & "$env:SystemRoot\System32\icacls.exe" $homeDir '/inheritance:r' '/grant:r' '*S-1-5-18:(OI)(CI)F' '*S-1-5-32-544:(OI)(CI)F' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw '设置安装目录权限失败' }
    if ($PSScriptRoot -ne $homeDir) {
        foreach ($item in 'publisher.pem','release.cjs','github.cjs','deploy.cjs','server.cjs','wizard.ps1') {
            Copy-Item -LiteralPath (Join-Path $PSScriptRoot $item) -Destination $homeDir -Recurse -Force
        }
    }
    & $node "$homeDir\server.cjs" init $port
    if ($LASTEXITCODE -ne 0) { throw '初始化失败，请核对网络、端口、目录和服务状态后重试。' }
    $argsLine = '-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "' + $homeDir + '\wizard.ps1" -Mode Auto'
    $act = New-ScheduledTaskAction -Execute $psExe -Argument $argsLine -WorkingDirectory $homeDir
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(2) -RepetitionInterval (New-TimeSpan -Minutes 2)
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 30)
    Register-ScheduledTask -TaskName $task -Action $act -Trigger $trigger -Settings $settings -User 'SYSTEM' -RunLevel Highest -Force | Out-Null
    Write-Host "安装完成。日志位于 $homeDir\data\updates.log"
}
function Manage-Updater {
    Write-Host '1 立即检查并安装   2 查看日志   3 回滚上一版   4 批准数据库兼容版本'
    Write-Host '5 暂停自动更新     6 恢复更新   7 注销计划任务（保留备份和配置）'
    $choice = Read-Host '请选择编号，直接回车退出'
    switch ($choice) {
        '1' { & $node "$homeDir\server.cjs" check }
        '2' { Get-Content -LiteralPath "$homeDir\data\updates.log" -Encoding UTF8 -Tail 40; return }
        '3' { if ((Read-Host '仅回滚应用，不恢复数据库。确认请输入 ROLLBACK') -cne 'ROLLBACK') { return }
              & $node "$homeDir\server.cjs" rollback }
        '4' { $version = Read-Host '请先确认数据库已备份且兼容新旧版。输入日志中暂停的版本号'
              if ($version -notmatch '^\d+$') { throw '版本号错误' }
              & $node "$homeDir\server.cjs" approve $version }
        '5' { Disable-ScheduledTask -TaskName $task; return }
        '6' { Enable-ScheduledTask -TaskName $task; return }
        '7' { Unregister-ScheduledTask -TaskName $task -Confirm; return }
        default { return }
    }
    if ($LASTEXITCODE -ne 0) { throw '操作失败，请查看更新日志' }
}
$mutex = [Threading.Mutex]::new($false,'Global\BugCloseGitHubUpdater')
$owned = $false
try {
    try { $owned = $mutex.WaitOne(0) } catch [Threading.AbandonedMutexException] { $owned = $true }
    if (!$owned) { throw '其他更新操作正在执行' }
    if ($Mode -eq 'Install') { Install-Updater }
    elseif ($Mode -eq 'Manage') { Manage-Updater }
    else {
        & $node "$homeDir\server.cjs" auto
        exit $LASTEXITCODE
    }
} catch {
    Write-Host $_.Exception.Message -ForegroundColor Red
    exit 1
} finally {
    if ($owned) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
    if ($Mode -ne 'Auto') { Read-Host '回车关闭窗口' | Out-Null }
}
