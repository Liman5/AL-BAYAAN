# ============================================================
# AL-BAYAAN — Verso de la carte : écriture de la ligne de contact
#
# Dessine la ligne « +228 71 78 36 23 / +233 594225745 » sur le fond
# nettoyé (data/staff-cards/verso-fond-vierge.png) et produit
# public/staff-cards/templates/verso.png.
#
# L'e-mail de l'école (x ≈ 607) n'est pas touché : la ligne téléphonique
# est calibrée pour s'arrêter avant (fin ≈ x 592).
#
# Pour changer un numéro : modifier $text ci-dessous, relancer
#   node scripts/verso-contact-inpaint.cjs      (efface l'ancienne ligne)
#   powershell -File scripts/verso-contact-draw.ps1   (écrit la nouvelle)
# ============================================================
Add-Type -AssemblyName System.Drawing
$root = (Get-Location).Path
$source = Join-Path $root 'data\staff-cards\verso-fond-vierge.png'
$target = Join-Path $root 'public\staff-cards\templates\verso.png'

$text = '+228 71 78 36 23 / +233 594225745'
$sizePx = 32          # hauteur de chiffre ≈ 25 px (original 30 px)
$startX = 124.0       # début de la ligne
$glyphTop = 707       # haut des chiffres

$bmp = New-Object System.Drawing.Bitmap ([System.Drawing.Bitmap]::FromFile($source))
$font = New-Object System.Drawing.Font('Impact', $sizePx, [System.Drawing.FontStyle]::Regular, [System.Drawing.GraphicsUnit]::Pixel)
$fmt = [System.Drawing.StringFormat]::GenericTypographic
$fmt.FormatFlags = $fmt.FormatFlags -bor [System.Drawing.StringFormatFlags]::MeasureTrailingSpaces

# Décalage mesuré entre le haut du glyphe et l'origine du texte (Impact 32 px)
$probe = New-Object System.Drawing.Bitmap 400, 160
$pg = [System.Drawing.Graphics]::FromImage($probe)
$pg.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$pg.Clear([System.Drawing.Color]::White)
$pg.DrawString('0123456789', $font, [System.Drawing.Brushes]::Black, 20, 60, $fmt)
$top = -1
for ($y = 0; $y -lt 160; $y++) {
  for ($x = 10; $x -lt 300; $x++) { if ($probe.GetPixel($x, $y).R -lt 128) { $top = $y; break } }
  if ($top -ge 0) { break }
}
$pg.Dispose(); $probe.Dispose()
$offset = $top - 60

$draw = [System.Drawing.Graphics]::FromImage($bmp)
$draw.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
$draw.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
$brush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(0, 0, 0))

$cursor = $startX
$y = $glyphTop - $offset
foreach ($ch in $text.ToCharArray()) {
  $s = [string]$ch
  $draw.DrawString($s, $font, $brush, $cursor, $y, $fmt)
  $cursor += $draw.MeasureString($s, $font, 10000, $fmt).Width + 0.4
  if ($ch -eq '/') { $cursor += 2 }
}

Write-Output ("Fin de la ligne : x = {0:N0} px (l'e-mail commence à 607)" -f $cursor)

$draw.Dispose(); $font.Dispose(); $brush.Dispose()
$bmp.Save($target, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Output 'verso.png mis à jour.'
