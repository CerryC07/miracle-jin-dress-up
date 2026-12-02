param(
  [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$siteRoot = [IO.Path]::GetFullPath($PSScriptRoot)
$bindAddress = [Net.IPAddress]::Parse('127.0.0.1')
$listener = $null
$selectedPort = $null

function Write-HttpResponse {
  param(
    [IO.Stream]$Stream,
    [int]$StatusCode,
    [string]$StatusText,
    [string]$ContentType,
    [byte[]]$Body,
    [bool]$HeadOnly = $false
  )

  $headerText = "HTTP/1.1 $StatusCode $StatusText`r`n" +
    "Content-Type: $ContentType`r`n" +
    "Content-Length: $($Body.Length)`r`n" +
    "Cache-Control: no-store, no-cache, must-revalidate`r`n" +
    "Connection: close`r`n`r`n"
  $headerBytes = [Text.Encoding]::ASCII.GetBytes($headerText)
  $Stream.Write($headerBytes, 0, $headerBytes.Length)
  if (-not $HeadOnly -and $Body.Length -gt 0) {
    $Stream.Write($Body, 0, $Body.Length)
  }
  $Stream.Flush()
}

$mimeTypes = @{
  '.html' = 'text/html; charset=utf-8'
  '.htm'  = 'text/html; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.js'   = 'text/javascript; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.jpeg' = 'image/jpeg'
  '.gif'  = 'image/gif'
  '.webp' = 'image/webp'
  '.svg'  = 'image/svg+xml'
  '.ico'  = 'image/x-icon'
  '.mp3'  = 'audio/mpeg'
  '.wav'  = 'audio/wav'
  '.ogg'  = 'audio/ogg'
  '.md'   = 'text/markdown; charset=utf-8'
  '.txt'  = 'text/plain; charset=utf-8'
}

foreach ($candidatePort in 8765..8775) {
  $candidateListener = $null
  try {
    $candidateListener = [Net.Sockets.TcpListener]::new($bindAddress, $candidatePort)
    $candidateListener.Start()
    $listener = $candidateListener
    $selectedPort = $candidatePort
    break
  } catch {
    if ($candidateListener) {
      $candidateListener.Stop()
    }
  }
}

if (-not $listener) {
  throw 'Ports 8765-8775 are busy. The local web server could not start.'
}

$siteAddress = "http://127.0.0.1:$selectedPort/"
Write-Host ''
Write-Host 'Miracle Jin local website is running.' -ForegroundColor Green
Write-Host "Address: $siteAddress" -ForegroundColor Cyan
Write-Host 'Keep this window open while playing.' -ForegroundColor Yellow
Write-Host 'If the browser does not open, copy the address above into your browser.'
Write-Host ''

if (-not $NoBrowser) {
  Start-Process $siteAddress
}

$rootPrefix = $siteRoot.TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar

try {
  while ($true) {
    $client = $listener.AcceptTcpClient()
    $reader = $null
    try {
      $stream = $client.GetStream()
      $reader = [IO.StreamReader]::new($stream, [Text.Encoding]::ASCII, $false, 1024, $true)
      $requestLine = $reader.ReadLine()

      do {
        $headerLine = $reader.ReadLine()
      } while ($null -ne $headerLine -and $headerLine -ne '')

      if ([string]::IsNullOrWhiteSpace($requestLine)) {
        continue
      }

      $requestParts = $requestLine.Split(' ', [StringSplitOptions]::RemoveEmptyEntries)
      if ($requestParts.Length -lt 2) {
        $badRequestBody = [Text.Encoding]::UTF8.GetBytes('Invalid request.')
        Write-HttpResponse -Stream $stream -StatusCode 400 -StatusText 'Bad Request' -ContentType 'text/plain; charset=utf-8' -Body $badRequestBody
        continue
      }

      $method = $requestParts[0].ToUpperInvariant()
      if ($method -ne 'GET' -and $method -ne 'HEAD') {
        $methodBody = [Text.Encoding]::UTF8.GetBytes('Only GET and HEAD are supported.')
        Write-HttpResponse -Stream $stream -StatusCode 405 -StatusText 'Method Not Allowed' -ContentType 'text/plain; charset=utf-8' -Body $methodBody
        continue
      }

      $requestUri = [Uri]::new([Uri]$siteAddress, $requestParts[1])
      $decodedPath = [Uri]::UnescapeDataString($requestUri.AbsolutePath)
      if ($decodedPath -eq '/') {
        $relativePath = 'index.html'
      } else {
        $relativePath = $decodedPath.TrimStart('/').Replace('/', [IO.Path]::DirectorySeparatorChar)
      }

      $filePath = [IO.Path]::GetFullPath((Join-Path $siteRoot $relativePath))
      if (-not $filePath.StartsWith($rootPrefix, [StringComparison]::OrdinalIgnoreCase)) {
        $forbiddenBody = [Text.Encoding]::UTF8.GetBytes('Forbidden path.')
        Write-HttpResponse -Stream $stream -StatusCode 403 -StatusText 'Forbidden' -ContentType 'text/plain; charset=utf-8' -Body $forbiddenBody -HeadOnly:($method -eq 'HEAD')
        continue
      }

      if (Test-Path -LiteralPath $filePath -PathType Container) {
        $filePath = Join-Path $filePath 'index.html'
      }

      if (-not (Test-Path -LiteralPath $filePath -PathType Leaf)) {
        $notFoundBody = [Text.Encoding]::UTF8.GetBytes('File not found.')
        Write-HttpResponse -Stream $stream -StatusCode 404 -StatusText 'Not Found' -ContentType 'text/plain; charset=utf-8' -Body $notFoundBody -HeadOnly:($method -eq 'HEAD')
        continue
      }

      $body = [IO.File]::ReadAllBytes($filePath)
      $extension = [IO.Path]::GetExtension($filePath).ToLowerInvariant()
      $contentType = $mimeTypes[$extension]
      if (-not $contentType) {
        $contentType = 'application/octet-stream'
      }

      Write-HttpResponse -Stream $stream -StatusCode 200 -StatusText 'OK' -ContentType $contentType -Body $body -HeadOnly:($method -eq 'HEAD')
    } catch {
      try {
        if ($stream -and $stream.CanWrite) {
          $errorBody = [Text.Encoding]::UTF8.GetBytes('Local web server error.')
          Write-HttpResponse -Stream $stream -StatusCode 500 -StatusText 'Internal Server Error' -ContentType 'text/plain; charset=utf-8' -Body $errorBody
        }
      } catch {
        # No action is needed when the client disconnects early.
      }
    } finally {
      if ($reader) {
        $reader.Dispose()
      }
      $client.Dispose()
    }
  }
} finally {
  $listener.Stop()
}
