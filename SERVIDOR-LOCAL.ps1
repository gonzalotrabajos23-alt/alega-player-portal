$ErrorActionPreference = "Stop"
$root = [System.IO.Path]::GetFullPath($PSScriptRoot)
$rootPrefix = $root.TrimEnd([System.IO.Path]::DirectorySeparatorChar, [System.IO.Path]::AltDirectorySeparatorChar) + [System.IO.Path]::DirectorySeparatorChar
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 8000)
try {
  $listener.Start()
  Start-Process "http://localhost:8000/integracion/cargar-ordenador-central.html"
  Write-Host "Servidor activo en http://localhost:8000"
  Write-Host "Deja esta ventana abierta. Para detenerlo, pulsa Ctrl+C."
  while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
      $stream = $client.GetStream()
      $stream.ReadTimeout = 5000
      $request = New-Object System.Collections.Generic.List[byte]
      while ($true) {
        $b = $stream.ReadByte()
        if ($b -lt 0) { break }
        $request.Add([byte]$b)
        $n = $request.Count
        if ($n -ge 4 -and $request[$n-4] -eq 13 -and $request[$n-3] -eq 10 -and $request[$n-2] -eq 13 -and $request[$n-1] -eq 10) { break }
        if ($n -gt 16384) { break }
      }
      $headerText = [Text.Encoding]::ASCII.GetString($request.ToArray())
      $firstLine = ($headerText -split "`r?`n")[0]
      $parts = $firstLine.Split(" ")
      $method = $parts[0]
      $relative = if ($parts.Length -gt 1) { [Uri]::UnescapeDataString(($parts[1] -split "\?")[0]).TrimStart("/") } else { "" }
      if ([string]::IsNullOrWhiteSpace($relative)) { $relative = "index.html" }
      $target = [System.IO.Path]::GetFullPath((Join-Path $root $relative))
      if (-not $target.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase)) { throw "Ruta no permitida" }
      if ($method -ne "GET" -and $method -ne "HEAD") {
        $status = "405 Method Not Allowed"; $body = [Text.Encoding]::UTF8.GetBytes("Method not allowed"); $type = "text/plain; charset=utf-8"
      } elseif (-not (Test-Path -LiteralPath $target -PathType Leaf)) {
        $status = "404 Not Found"; $body = [Text.Encoding]::UTF8.GetBytes("Not found: $relative"); $type = "text/plain; charset=utf-8"
      } else {
        $status = "200 OK"; $body = [IO.File]::ReadAllBytes($target)
        $ext = [IO.Path]::GetExtension($target).ToLowerInvariant()
        $type = switch ($ext) {
          ".html" { "text/html; charset=utf-8" }
          ".js" { "application/javascript; charset=utf-8" }
          ".css" { "text/css; charset=utf-8" }
          ".json" { "application/json; charset=utf-8" }
          ".svg" { "image/svg+xml" }
          ".png" { "image/png" }
          ".jpg" { "image/jpeg" }
          ".jpeg" { "image/jpeg" }
          ".webp" { "image/webp" }
          ".ico" { "image/x-icon" }
          default { "application/octet-stream" }
        }
      }
      $length = $body.Length
      $head = "HTTP/1.1 $status`r`nContent-Type: $type`r`nContent-Length: $length`r`nConnection: close`r`n`r`n"
      $headBytes = [Text.Encoding]::ASCII.GetBytes($head)
      $stream.Write($headBytes, 0, $headBytes.Length)
      if ($method -ne "HEAD" -and $length -gt 0) { $stream.Write($body, 0, $length) }
      $stream.Flush()
    } catch {
      try {
        $msg = [Text.Encoding]::UTF8.GetBytes("500 Server Error")
        $h = [Text.Encoding]::ASCII.GetBytes("HTTP/1.1 500 Internal Server Error`r`nContent-Length: $($msg.Length)`r`nConnection: close`r`n`r`n")
        $stream.Write($h,0,$h.Length); $stream.Write($msg,0,$msg.Length)
      } catch {}
    } finally { $client.Close() }
  }
} finally { $listener.Stop() }
