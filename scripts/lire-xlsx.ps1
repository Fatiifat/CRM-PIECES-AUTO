param([string]$Fichier, [string]$Sortie)
# Lecture seule d'un .xlsx (zip + XML) : feuilles, cellules, valeurs affichables. Écrit un JSON.
Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
$flux = [IO.File]::Open($Fichier, 'Open', 'Read', 'ReadWrite')
$zip = New-Object IO.Compression.ZipArchive($flux, [IO.Compression.ZipArchiveMode]::Read)
function Read-Part([string]$nom) {
  $e = $zip.GetEntry($nom); if (-not $e) { return $null }
  $r = New-Object IO.StreamReader($e.Open(), [Text.Encoding]::UTF8); $t = $r.ReadToEnd(); $r.Close(); [xml]$t
}
$ns = @{ m = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'; r = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships' }
$partages = @()
$ss = Read-Part 'xl/sharedStrings.xml'
if ($ss) { foreach ($si in $ss.sst.si) { $partages += (Select-Xml -Xml $si -XPath './/m:t' -Namespace $ns | ForEach-Object { $_.Node.InnerText }) -join '' } }
$wb = Read-Part 'xl/workbook.xml'
$rels = Read-Part 'xl/_rels/workbook.xml.rels'
$res = @()
foreach ($s in $wb.workbook.sheets.sheet) {
  $rid = $s.GetAttribute('id', $ns.r)
  $cible = ($rels.Relationships.Relationship | Where-Object { $_.Id -eq $rid }).Target
  $chemin = if ($cible.StartsWith('/')) { $cible.TrimStart('/') } else { 'xl/' + $cible }
  $x = Read-Part $chemin
  $lignes = @()
  foreach ($row in (Select-Xml -Xml $x -XPath '//m:sheetData/m:row' -Namespace $ns)) {
    $cells = [ordered]@{}
    foreach ($c in $row.Node.c) {
      $col = ($c.r -replace '\d', '')
      $v = $c.v
      if ($c.t -eq 's') { $v = $partages[[int]$v] }
      elseif ($c.t -eq 'inlineStr') { $v = (Select-Xml -Xml $c -XPath './/m:t' -Namespace $ns | ForEach-Object { $_.Node.InnerText }) -join '' }
      if ($null -ne $v -and "$v" -ne '') { $cells[$col] = "$v" }
    }
    if ($cells.Count) { $lignes += [pscustomobject]@{ n = [int]$row.Node.r; c = $cells } }
  }
  $fusion = @(Select-Xml -Xml $x -XPath '//m:mergeCell' -Namespace $ns | ForEach-Object { $_.Node.ref })
  $res += [pscustomobject]@{ feuille = $s.name; etat = $s.state; lignes = $lignes; fusions = $fusion }
}
$zip.Dispose(); $flux.Close()
$res | ConvertTo-Json -Depth 6 -Compress | Out-File -LiteralPath $Sortie -Encoding utf8
