# 原创几何远山与收藏图标；仅用于推荐页，不依赖第三方图片或字体。
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$assetRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../static/recommend'))
New-Item -ItemType Directory -Force -Path $assetRoot | Out-Null
$bitmap = [System.Drawing.Bitmap]::new(750,390)
$graphic = [System.Drawing.Graphics]::FromImage($bitmap)
try {
    $graphic.Clear([System.Drawing.Color]::Transparent)
    $graphic.SmoothingMode = 'AntiAlias'
    $layers = @(
        @{ points = @(220,270, 300,194, 330,170, 400,202, 465,210, 500,158, 540,179, 610,116, 641,135, 672,170, 720,140, 750,145); color = '#dce5d3'; alpha = 55 },
        @{ points = @(290,340, 368,280, 440,284, 487,232, 535,240, 570,193, 607,205, 653,155, 690,166, 730,126, 750,135); color = '#bccfb3'; alpha = 80 },
        @{ points = @(460,383, 530,319, 577,300, 620,250, 644,258, 676,209, 706,182, 728,145, 750,143); color = '#91ad89'; alpha = 100 }
    )
    foreach ($layer in $layers) {
        $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
        $points = [System.Collections.Generic.List[System.Drawing.PointF]]::new()
        for ($i=0; $i -lt $layer.points.Count; $i+=2) { $points.Add([System.Drawing.PointF]::new($layer.points[$i],$layer.points[$i+1])) }
        $path.AddCurve($points.ToArray(),0.35)
        $path.AddLine(750,390,220,390)
        $path.CloseFigure()
        $rgb=[System.Drawing.ColorTranslator]::FromHtml($layer.color)
        $brush = [System.Drawing.Drawing2D.LinearGradientBrush]::new([System.Drawing.Point]::new(0,125),[System.Drawing.Point]::new(0,390),[System.Drawing.Color]::FromArgb($layer.alpha,$rgb),[System.Drawing.Color]::FromArgb(0,$rgb))
        try { $graphic.FillPath($brush,$path) } finally { $path.Dispose(); $brush.Dispose() }
    }
    $bitmap.Save((Join-Path $assetRoot 'mountains.png'),[System.Drawing.Imaging.ImageFormat]::Png)
} finally { $graphic.Dispose(); $bitmap.Dispose() }
foreach ($filled in @($false,$true)) {
    $bitmap=[System.Drawing.Bitmap]::new(72,72); $graphic=[System.Drawing.Graphics]::FromImage($bitmap)
    $path=[System.Drawing.Drawing2D.GraphicsPath]::new(); $pen=[System.Drawing.Pen]::new([System.Drawing.ColorTranslator]::FromHtml('#c94d2e'),1.8)
    $brush=[System.Drawing.SolidBrush]::new($pen.Color)
    try {
        $graphic.Clear([System.Drawing.Color]::Transparent); $graphic.SmoothingMode='AntiAlias'; $graphic.ScaleTransform(3,3)
        $pen.StartCap='Round'; $pen.EndCap='Round'; $pen.LineJoin='Round'
        $path.AddBezier(12,21,8,17,2,13,2,8); $path.AddBezier(2,8,2,2,9,1,12,6); $path.AddBezier(12,6,15,1,22,2,22,8); $path.AddBezier(22,8,22,13,16,17,12,21); $path.CloseFigure()
        if ($filled) { $graphic.FillPath($brush,$path) } else { $graphic.DrawPath($pen,$path) }
        $name=if ($filled) { 'heart-active.png' } else { 'heart.png' }
        $bitmap.Save((Join-Path $assetRoot $name),[System.Drawing.Imaging.ImageFormat]::Png)
    } finally { $path.Dispose(); $pen.Dispose(); $brush.Dispose(); $graphic.Dispose(); $bitmap.Dispose() }
}
