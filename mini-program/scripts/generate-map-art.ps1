# 地图专用编号标记与控件，原创几何绘制；不生成经纬度或地理底图。
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$assetRoot=[System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../static/map'))
New-Item -ItemType Directory -Force -Path (Join-Path $assetRoot 'markers') | Out-Null
$palette=@{excellent='#315d44';good='#71914e';fair='#b29245';weak='#ac6951';poor='#a24b4b';insufficient='#8c9488'}
foreach ($key in $palette.Keys) {
    for ($ordinal=1; $ordinal -le 20; $ordinal++) {
        $bitmap=[System.Drawing.Bitmap]::new(90,90); $g=[System.Drawing.Graphics]::FromImage($bitmap)
        $fill=[System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($palette[$key]))
        $outline=[System.Drawing.Pen]::new([System.Drawing.Color]::White,4)
        $font=[System.Drawing.Font]::new('Arial',42,[System.Drawing.FontStyle]::Regular,[System.Drawing.GraphicsUnit]::Pixel)
        $format=[System.Drawing.StringFormat]::new(); $format.Alignment='Center'; $format.LineAlignment='Center'
        try {
            $g.Clear([System.Drawing.Color]::Transparent); $g.SmoothingMode='AntiAlias'; $g.TextRenderingHint='AntiAliasGridFit'
            $g.FillEllipse($fill,4,4,82,82); $g.DrawEllipse($outline,4,4,82,82)
            $g.DrawString([string]$ordinal,$font,[System.Drawing.Brushes]::White,[System.Drawing.RectangleF]::new(0,1,90,86),$format)
            $bitmap.Save((Join-Path $assetRoot "markers/$key-$ordinal.png"),[System.Drawing.Imaging.ImageFormat]::Png)
        } finally { $format.Dispose(); $font.Dispose(); $outline.Dispose(); $fill.Dispose(); $g.Dispose(); $bitmap.Dispose() }
    }
}
foreach ($name in @('locate','list','arrow')) {
    $bitmap=[System.Drawing.Bitmap]::new(72,72); $g=[System.Drawing.Graphics]::FromImage($bitmap)
    $pen=[System.Drawing.Pen]::new([System.Drawing.ColorTranslator]::FromHtml('#234b36'),1.7)
    $pen.StartCap='Round'; $pen.EndCap='Round'; $pen.LineJoin='Round'
    try {
        $g.Clear([System.Drawing.Color]::Transparent); $g.SmoothingMode='AntiAlias'; $g.ScaleTransform(3,3)
        if ($name -eq 'locate') { $g.DrawEllipse($pen,5,5,14,14); $g.DrawEllipse($pen,9.5,9.5,5,5); $g.DrawLine($pen,12,2,12,5); $g.DrawLine($pen,12,19,12,22); $g.DrawLine($pen,2,12,5,12); $g.DrawLine($pen,19,12,22,12) }
        elseif ($name -eq 'list') { foreach ($y in @(6,12,18)) { $g.DrawLine($pen,3,$y,4,$y); $g.DrawLine($pen,8,$y,21,$y) } }
        else { $g.DrawLine($pen,9,5,16,12); $g.DrawLine($pen,16,12,9,19) }
        $bitmap.Save((Join-Path $assetRoot "$name.png"),[System.Drawing.Imaging.ImageFormat]::Png)
    } finally { $pen.Dispose(); $g.Dispose(); $bitmap.Dispose() }
}
