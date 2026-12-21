$ErrorActionPreference = 'Stop'
$archive = 'vkf-0.8.0-windows-x86_64.zip'
$target = Join-Path $PWD ('extracted-' + [Guid]::NewGuid().ToString('N'))
Expand-Archive -LiteralPath $archive -DestinationPath $target
$compiler = Join-Path $target 'vkf.exe'
$version = (& $compiler --version).Trim()
if ($version -ne 'VKF 0.8.0') { throw "Unexpected version $version" }
$binding = (& $compiler --source-binding).Trim()
$results = @()
foreach ($name in 'scalar-control', 'fixed-vector', 'record-value', 'spectral-norm') {
  $inputFile = Join-Path $PWD "programs\$name.vkf"
  $source = [IO.File]::ReadAllText($inputFile)
  $times = @()
  $first = $null
  for ($i=-1; $i -lt 7; $i++) {
    $proc = New-Object Diagnostics.Process
    $proc.StartInfo.FileName = $compiler
    $proc.StartInfo.UseShellExecute = $false
    $proc.StartInfo.RedirectStandardInput = $true
    $proc.StartInfo.RedirectStandardOutput = $true
    $watch = [Diagnostics.Stopwatch]::StartNew()
    [void]$proc.Start()
    $proc.StandardInput.Write($source)
    $proc.StandardInput.Close()
    $output = $proc.StandardOutput.ReadToEnd()
    $proc.WaitForExit()
    $watch.Stop()
    if ($proc.ExitCode -ne 0) { throw "Compiler failed $name $($proc.ExitCode)" }
    $proc.Dispose()
    if ($i -ge 0) { $times += $watch.Elapsed.TotalMilliseconds }
    if ($i -eq -1) {
      $first = $output
      [IO.File]::WriteAllText((Join-Path $PWD "$name.json"),$output,(New-Object Text.UTF8Encoding($false)))
    } elseif ($output -ne $first) { throw "Non-reproducible output for $name" }
  }
  $results += @{ name=$name; samples=$times; sha256=(Get-FileHash $inputFile).Hash.ToLowerInvariant() }
}
@{ version=$version; binding=$binding; host=[Environment]::OSVersion.VersionString;
   archive=(Get-FileHash $archive).Hash.ToLowerInvariant(); compiler=(Get-FileHash $compiler).Hash.ToLowerInvariant();
   results=$results } | ConvertTo-Json -Depth 6 | Set-Content -Encoding Ascii 'windows.json'
