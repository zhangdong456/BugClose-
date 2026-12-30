@echo off
setlocal DisableDelayedExpansion
title BugClose - GitHub Network Check
set "BC_CHECK_FILE=%~f0"
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command "$s=[IO.File]::ReadAllText($env:BC_CHECK_FILE,[Text.Encoding]::GetEncoding(936)); & ([scriptblock]::Create($s.Substring($s.IndexOf('# POWERSHELL' + ' START'))))"
set "result=%errorlevel%"
if not "%result%"=="0" echo Check did not finish normally. Please copy the error above.
echo.
pause
exit /b %result%
# POWERSHELL START
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$report = New-Object 'System.Collections.Generic.List[string]'
$started = Get-Date
$api = 'https://api.github.com/repos/nlohmann/json/releases'
$web = 'https://github.com/nlohmann/json/releases/tag/v3.11.3'
$fileUrl = 'https://github.com/nlohmann/json/releases/download/v3.11.3/json.hpp'
$asset = "$api/assets/137901878"
$expected = '9BEA4C8066EF4A1C206B2BE5A36302F8926F7FDC6087AF5D20B417D0CF103EA6'
function Show-Line([string]$Text, [string]$Color='Gray') {
    $report.Add($Text)
    Write-Host $Text -ForegroundColor $Color
}
function Explain-Failure($ex) {
    $cause = $ex.GetBaseException()
    if ($ex -is [Net.WebException]) { $cause = $ex }
    if ($cause -is [Net.WebException]) {
        if ($cause.Response) {
            $status = [int]$cause.Response.StatusCode
            $left = $cause.Response.Headers['X-RateLimit-Remaining']
            $retry = $cause.Response.Headers['Retry-After']
            $cause.Response.Dispose()
            if ($status -eq 429 -or ($status -eq 403 -and ($left -eq '0' -or $retry))) {
                return "HTTP $status 请求受限，稍后重试"
            }
            if ($status -eq 403) { return 'HTTP 403 访问被拒绝，可能是访问策略或限流' }
            if ($status -eq 404) { return 'HTTP 404 测试资源不可用' }
            if ($status -eq 407) { return 'HTTP 407 代理要求登录' }
            return "HTTP $status"
        }
        switch ($cause.Status.ToString()) {
            'NameResolutionFailure' { return '域名解析失败' }
            'ProxyNameResolutionFailure' { return '代理域名解析失败' }
            'Timeout' { return '请求超时' }
            'ConnectFailure' { return 'HTTPS 连接失败' }
            'TrustFailure' { return 'HTTPS 证书校验失败' }
            'SecureChannelFailure' { return 'TLS 握手失败' }
            default { return ('网络错误 ' + $cause.Status) }
        }
    }
    if ($cause -is [TimeoutException]) { return '请求超时' }
    if ($cause -is [Net.Sockets.SocketException]) { return ('网络错误 ' + $cause.SocketErrorCode) }
    if ($cause -is [IO.InvalidDataException]) { return $cause.Message }
    return ('未完成，错误类型 ' + $cause.GetType().Name)
}
function Measure-GitHub([string]$url, [string]$kind, [int]$timeoutMs) {
    $timer = [Diagnostics.Stopwatch]::StartNew()
    $response = $null
    $memory = $null
    $sha = $null
    $domain = ([uri]$url).Host
    $result = [pscustomobject]@{OK=$false; Ms=0; First=0; Speed=0; Reason=''; Domain=$domain}
    try {
        for ($i=0; $i -le 4; $i++) {
            $left = $timeoutMs - $timer.ElapsedMilliseconds
            if ($left -lt 1) { throw [TimeoutException]::new() }
            $request = [Net.HttpWebRequest]::Create($url)
            $request.UserAgent = 'BugClose-NetworkCheck/1.0'
            $request.Method = 'GET'
            $request.KeepAlive = $false
            $request.AllowAutoRedirect = $false
            $request.Timeout = [int]$left
            $request.ReadWriteTimeout = [int]$left
            $request.Headers['Cache-Control'] = 'no-cache'
            if ($kind -eq 'api') { $request.Accept = 'application/vnd.github+json' }
            if ($kind -eq 'file') { $request.Accept = 'application/octet-stream' }
            $response = $request.GetResponse()
            $status = [int]$response.StatusCode
            if ($status -eq 200) { break }
            if ($status -notin 301,302,303,307,308 -or $i -eq 4) {
                throw [IO.InvalidDataException]::new("HTTP $status 响应异常")
            }
            $next = [uri]::new($response.ResponseUri, $response.Headers['Location'])
            $response.Dispose()
            $response = $null
            if ($next.Scheme -ne 'https' -or $next.Port -ne 443 -or $next.UserInfo -or
                $next.Host -notmatch '^(github\.com|api\.github\.com|[a-z0-9.-]+\.githubusercontent\.com)$') {
                throw [IO.InvalidDataException]::new('跳转到非预期地址，已停止')
            }
            $url = $next.AbsoluteUri
            $result.Domain = $next.Host
        }
        $stream = $response.GetResponseStream()
        $buffer = New-Object byte[] 32768
        $memory = [IO.MemoryStream]::new()
        $limit = if ($kind -eq 'file') { 919975 } else { 2097152 }
        while ($true) {
            $left = $timeoutMs - $timer.ElapsedMilliseconds
            if ($left -lt 1) { throw [TimeoutException]::new() }
            if ($stream.CanTimeout) { $stream.ReadTimeout = [int]$left }
            $n = $stream.Read($buffer,0,$buffer.Length)
            if ($n -eq 0) { break }
            if ($memory.Length -eq 0) { $result.First = $timer.ElapsedMilliseconds }
            if ($memory.Length + $n -gt $limit) { throw [IO.InvalidDataException]::new('响应超出预期大小') }
            $memory.Write($buffer,0,$n)
            if ($kind -eq 'page' -and $memory.Length -ge 4096) { break }
        }
        $timer.Stop()
        if ($timer.ElapsedMilliseconds -gt $timeoutMs) { throw [TimeoutException]::new() }
        if ($kind -eq 'file') {
            if ($memory.Length -ne 919975) { throw [IO.InvalidDataException]::new('下载长度不符，可能被截断或返回了网页') }
            $sha = [Security.Cryptography.SHA256]::Create()
            $digest = [BitConverter]::ToString($sha.ComputeHash($memory.ToArray())).Replace('-','')
            if ($digest -ne $expected) { throw [IO.InvalidDataException]::new('文件 SHA-256 不符') }
            $result.Speed = $memory.Length / 1024 / [Math]::Max(0.001,$timer.Elapsed.TotalSeconds)
        } elseif ($kind -eq 'api') {
            try { $json = [Text.Encoding]::UTF8.GetString($memory.ToArray()) | ConvertFrom-Json }
            catch { throw [IO.InvalidDataException]::new('返回内容不是 GitHub JSON') }
            if (!$json.tag_name -or $json.html_url -notlike 'https://github.com/nlohmann/json/releases/tag/*') {
                throw [IO.InvalidDataException]::new('未返回预期的版本信息')
            }
        } elseif ($response.ContentType -notlike 'text/html*' -or !$memory.Length) {
            throw [IO.InvalidDataException]::new('未收到 HTML 页面')
        }
        $result.OK = $true
    } catch {
        $result.Reason = Explain-Failure $_.Exception
    } finally {
        $timer.Stop()
        $result.Ms = $timer.ElapsedMilliseconds
        if ($response) { $response.Dispose() }
        if ($memory) { $memory.Dispose() }
        if ($sha) { $sha.Dispose() }
    }
    return $result
}

function Run-Probe($number,$label,$url,$kind,$budget) {
    Write-Host ("[{0}/7] {1} 检测中..." -f $number,$label) -ForegroundColor DarkGray
    $r = Measure-GitHub $url $kind $budget
    if (!$r.OK) {
        Show-Line ("  {0}  失败  {1}  {2} ms  {3}" -f $label,$r.Reason,$r.Ms,$r.Domain) Yellow
    } elseif ($kind -eq 'file') {
        Show-Line ("  {0}  通过  首字节 {1} ms  总计 {2:N2} 秒  {3:N1} KiB/s" -f $label,$r.First,($r.Ms/1000),$r.Speed) Green
        Show-Line ("    {0}  SHA-256 一致" -f $r.Domain) DarkGray
    } else {
        Show-Line ("  {0}  通过  首字节 {1} ms  总计 {2} ms" -f $label,$r.First,$r.Ms) Green
    }
    return $r
}

Show-Line '=========================================================' Cyan
Show-Line '  BugClose   GitHub 自动更新网络检测   v1.0' White
Show-Line '=========================================================' Cyan
Show-Line ('检测时间  ' + $started.ToString('yyyy-MM-dd HH:mm:ss zzz'))
Show-Line '使用当前用户网络，无需登录。只发出公开 HTTPS 请求。'
Show-Line '样本为 nlohmann/json v3.11.3 的 json.hpp，约 898 KiB。'
Show-Line '下载 3 次，只在内存校验，不保存或运行样本。请等到显示结论。'
Show-Line ' '
$page = Run-Probe 1 '发布页首段' $web 'page' 10000
$queries = @()
$downloads = @()
for ($round=1; $round -le 3; $round++) {
    $queries += Run-Probe ($round*2) "版本查询 $round" "$api/latest" 'api' 10000
    if ($round -eq 2) {
        $downloads += Run-Probe 5 '公开直链' $fileUrl 'file' 30000
    } else {
        $downloads += Run-Probe ($round*2+1) "API 下载 $([int](($round+1)/2))" $asset 'file' 30000
    }
}

$qa = @($queries | Where-Object OK)
$da = @($downloads | Where-Object OK)
$apiFiles = @($downloads[0],$downloads[2] | Where-Object OK)
$slowQueries = @($qa | Where-Object { $_.Ms -gt 5000 })
$slowFiles = @($da | Where-Object { $_.Ms -gt 15000 })
$limited = @($queries + $downloads | Where-Object { $_.Reason -like '*请求受限*' })
Show-Line ' '
Show-Line '---------------------- 检测结果 -------------------------' Cyan
Show-Line ("版本查询 {0}/3 成功    下载校验 {1}/3 通过    其中 API 下载 {2}/2" -f $qa.Count,$da.Count,$apiFiles.Count) White
if ($da.Count) {
    $rate = ($da | Measure-Object -Property Speed -Average).Average
    Show-Line ("成功样本平均速度 {0:N1} KiB/s，包含连接和跳转耗时。" -f $rate)
}
if ($limited.Count) {
    Show-Line '建议：遇到 GitHub 限流，请稍后再测，暂不判断链路质量。' Yellow
} elseif ($qa.Count -eq 0 -or $da.Count -eq 0) {
    Show-Line '建议：本次未跑通版本查询或下载。先沿用 OSS，排查后复测。' Yellow
} elseif ($apiFiles.Count -eq 0) {
    Show-Line '建议：公开直链可用，但 API 下载失败。私有仓库优先用 OSS。' Yellow
} elseif ($qa.Count -lt 3 -or $da.Count -lt 3) {
    Show-Line '建议：有部分请求失败，暂时优先用 OSS，换个时段再测。' Yellow
} elseif ($slowQueries.Count -or $slowFiles.Count) {
    Show-Line '建议：链路已跑通，部分请求耗时较长。对上线时效要求高时优先用 OSS。' Yellow
} else {
    Show-Line '建议：本次 GitHub 查询和下载表现良好，可以试用 Releases 自动更新。' Green
}
if (!$page.OK) { Show-Line '发布页未通过，仅供参考。自动更新主要取决于 API 和下载。' }
Show-Line '本工具将查询超过 5 秒、下载超过 15 秒视为偏慢，供选型参考。'
Show-Line '仅测试当前用户的公开访问。私有仓库权限和后台服务账户需另行验证。'
Show-Line '没有测试 OSS 网络、修改系统配置、读取项目或连接业务服务。'
Show-Line ('总耗时 {0:N1} 秒' -f ((Get-Date)-$started).TotalSeconds)
$name = 'GitHub-Check-' + $started.ToString('yyyyMMdd-HHmmss-fff') + '.txt'
$saved = $false
foreach ($folder in @([IO.Path]::GetDirectoryName($env:BC_CHECK_FILE),[IO.Path]::GetTempPath())) {
    try {
        $dest = Join-Path $folder $name
        [IO.File]::WriteAllLines($dest,$report.ToArray(),[Text.UTF8Encoding]::new($true))
        Write-Host "报告已保存到 $dest" -ForegroundColor Cyan
        $saved = $true
        break
    } catch { continue }
}
if (!$saved) { Write-Host '无法保存报告，请截图保留检测结果。' -ForegroundColor Yellow }
