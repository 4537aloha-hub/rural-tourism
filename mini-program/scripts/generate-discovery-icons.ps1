# 原创矢量几何生成透明 PNG，仅用于指定发现页；不依赖字体或第三方素材。
# powershell -File mini-program/scripts/generate-discovery-icons.ps1
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$assetRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../static/discovery'))
New-Item -ItemType Directory -Force -Path $assetRoot | Out-Null

function New-DiscoveryIcon($name, $draw) {
    $bitmap = [System.Drawing.Bitmap]::new(72, 72)
    $graphic = [System.Drawing.Graphics]::FromImage($bitmap)
    try {
        $graphic.Clear([System.Drawing.Color]::Transparent)
        $graphic.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
        $graphic.ScaleTransform(3, 3)
        & $draw $graphic
        $bitmap.Save((Join-Path $assetRoot ($name + '.png')), [System.Drawing.Imaging.ImageFormat]::Png)
    } finally { $graphic.Dispose(); $bitmap.Dispose() }
}
function New-IconPen($color, $width = 1.7) {
    $pen = [System.Drawing.Pen]::new([System.Drawing.ColorTranslator]::FromHtml($color), $width)
    $pen.StartCap = 'Round'; $pen.EndCap = 'Round'; $pen.LineJoin = 'Round'
    return $pen
}
function New-IconBrush($color) { return [System.Drawing.SolidBrush]::new([System.Drawing.ColorTranslator]::FromHtml($color)) }
function New-HeartPath {
    $shape = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $shape.AddBezier(12,21, 8,17, 2,13, 2,8)
    $shape.AddBezier(2,8, 2,2, 9,1, 12,6)
    $shape.AddBezier(12,6, 15,1, 22,2, 22,8)
    $shape.AddBezier(22,8, 22,13, 16,17, 12,21)
    $shape.CloseFigure()
    return $shape
}
New-DiscoveryIcon 'search' { param($g)
    $p = New-IconPen '#193e2b'; try { $g.DrawEllipse($p, 4,3,12,12); $g.DrawLine($p,14,14,21,21) } finally { $p.Dispose() }
}
New-DiscoveryIcon 'pin' { param($g)
    $p = New-IconPen '#8a9083' 1.7
    $shape = [System.Drawing.Drawing2D.GraphicsPath]::new()
    try { $shape.AddBezier(12,22,8,16,4,12,4,8); $shape.AddBezier(4,8,4,-1,20,-1,20,8); $shape.AddBezier(20,8,20,12,16,16,12,22); $g.DrawPath($p,$shape); $g.DrawEllipse($p,9,5,6,6) } finally { $p.Dispose(); $shape.Dispose() }
}
New-DiscoveryIcon 'heart' { param($g)
    $p = New-IconPen '#fffef8' 1.8; $shape = New-HeartPath
    try { $g.DrawPath($p,$shape) } finally { $p.Dispose(); $shape.Dispose() }
}
New-DiscoveryIcon 'heart-active' { param($g)
    $b = New-IconBrush '#fffef8'; $shape = New-HeartPath
    try { $g.FillPath($b,$shape) } finally { $b.Dispose(); $shape.Dispose() }
}
New-DiscoveryIcon 'leaf' { param($g)
    $b = New-IconBrush '#28593c'; $shape = [System.Drawing.Drawing2D.GraphicsPath]::new(); $p=New-IconPen '#e5edd8' 1
    try { $shape.AddBezier(12,1,0,10,1,18,11,22); $shape.AddBezier(11,22,24,18,24,10,12,1); $g.FillPath($b,$shape); $g.DrawLine($p,12,6,12,23); $g.DrawLine($p,12,15,17,11) } finally { $b.Dispose(); $shape.Dispose(); $p.Dispose() }
}
New-DiscoveryIcon 'home' { param($g)
    $b = New-IconBrush '#28593c'; $shape = [System.Drawing.Drawing2D.GraphicsPath]::new()
    try { $shape.AddPolygon([System.Drawing.PointF[]]@([System.Drawing.PointF]::new(1,11),[System.Drawing.PointF]::new(12,1),[System.Drawing.PointF]::new(23,11),[System.Drawing.PointF]::new(20,11),[System.Drawing.PointF]::new(20,23),[System.Drawing.PointF]::new(4,23),[System.Drawing.PointF]::new(4,11))); $g.FillPath($b,$shape); $g.CompositingMode='SourceCopy'; $g.FillRectangle([System.Drawing.Brushes]::Transparent,10,14,4,10); $g.CompositingMode='SourceOver' } finally { $b.Dispose(); $shape.Dispose() }
}
New-DiscoveryIcon 'family' { param($g)
    $b = New-IconBrush '#a17d37'
    try { $g.FillEllipse($b,4,2,6,6); $g.FillEllipse($b,14,3,6,6); $g.FillEllipse($b,10,10,5,5); $g.FillPie($b,1,9,13,19,180,180); $g.FillPie($b,12,10,12,18,180,180); $g.FillRectangle($b,8,16,9,7) } finally { $b.Dispose() }
}
New-DiscoveryIcon 'basket' { param($g)
    $p=New-IconPen '#896c29' 2; $shape=[System.Drawing.Drawing2D.GraphicsPath]::new()
    try { $g.DrawLine($p,3,10,21,10); $g.DrawLine($p,6,10,10,3); $g.DrawLine($p,10,3,14,3); $g.DrawLine($p,14,3,18,10); $shape.AddPolygon([System.Drawing.PointF[]]@([System.Drawing.PointF]::new(4,10),[System.Drawing.PointF]::new(20,10),[System.Drawing.PointF]::new(18,22),[System.Drawing.PointF]::new(6,22))); $g.DrawPath($p,$shape); $g.DrawLine($p,9,14,10,18); $g.DrawLine($p,15,14,14,18) } finally { $p.Dispose(); $shape.Dispose() }
}
