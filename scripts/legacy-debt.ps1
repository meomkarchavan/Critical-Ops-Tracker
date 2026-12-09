$patterns = @('bg-\[#', 'text-slate-', 'border-white/', 'amber-', 'bg-\[')
$results = Get-ChildItem -Path src -Recurse -Include *.ts,*.tsx | ForEach-Object {
  $content = Get-Content -Path $_.FullName -Raw
  $count = 0
  foreach ($p in $patterns) {
    $count += ([regex]::Matches($content, $p)).Count
  }
  if ($count -gt 0) {
    [PSCustomObject]@{
      File = $_.FullName.Replace((Get-Location).Path + '\', '')
      Count = $count
    }
  }
} | Sort-Object -Property Count -Descending | Select-Object -First 15

$results | Format-Table -AutoSize
