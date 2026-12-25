param(
    [string]$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path,
    [int]$MaxDim = 280
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$csharp = @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;

public class MaskPoly {
    public float[] X;
    public float[] Y;
    public float FeatherPx;
    public MaskPoly(float[] x, float[] y, float featherPx) {
        X = x; Y = y; FeatherPx = featherPx;
    }
}

public static class RigRebuilder {
    private static bool PointInPoly(float px, float py, float[] vx, float[] vy) {
        bool inside = false;
        int n = vx.Length;
        for (int i = 0, j = n - 1; i < n; j = i++) {
            bool cond = ((vy[i] > py) != (vy[j] > py)) &&
                        (px < (vx[j] - vx[i]) * (py - vy[i]) / (vy[j] - vy[i] + 1e-6f) + vx[i]);
            if (cond) inside = !inside;
        }
        return inside;
    }

    private static float DistToSegment(float px, float py, float x1, float y1, float x2, float y2) {
        float dx = x2 - x1;
        float dy = y2 - y1;
        float lenSq = dx * dx + dy * dy;
        float t = lenSq < 1e-6f ? 0f : ((px - x1) * dx + (py - y1) * dy) / lenSq;
        if (t < 0f) t = 0f;
        if (t > 1f) t = 1f;
        float cx = x1 + t * dx;
        float cy = y1 + t * dy;
        return (float)Math.Sqrt((px - cx) * (px - cx) + (py - cy) * (py - cy));
    }

    private static float MinDistToPolyEdge(float px, float py, float[] vx, float[] vy) {
        float best = float.MaxValue;
        int n = vx.Length;
        for (int i = 0, j = n - 1; i < n; j = i++) {
            float d = DistToSegment(px, py, vx[j], vy[j], vx[i], vy[i]);
            if (d < best) best = d;
        }
        return best;
    }

    private static void KeepMainIslands(byte[] pixels, int stride, int x0, int y0, int x1, int y1, double minRatio) {
        int w = x1 - x0;
        int h = y1 - y0;
        if (w <= 0 || h <= 0) return;

        int[] labels = new int[w * h];
        List<int> sizes = new List<int>();
        sizes.Add(0); // label 0 unused
        int nextLabel = 1;
        Queue<int> q = new Queue<int>();

        int[] dx = { -1, 0, 1, -1, 1, -1, 0, 1 };
        int[] dy = { -1, -1, -1, 0, 0, 1, 1, 1 };

        for (int ly = 0; ly < h; ly++) {
            int rs = (y0 + ly) * stride;
            for (int lx = 0; lx < w; lx++) {
                int idx = ly * w + lx;
                if (labels[idx] != 0) continue;
                byte a = pixels[rs + (x0 + lx) * 4 + 3];
                if (a <= 20) continue;

                int label = nextLabel++;
                int count = 0;
                labels[idx] = label;
                q.Enqueue(idx);
                while (q.Count > 0) {
                    int cur = q.Dequeue();
                    count++;
                    int cy = cur / w;
                    int cx = cur % w;
                    for (int k = 0; k < 8; k++) {
                        int nx = cx + dx[k];
                        int ny = cy + dy[k];
                        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
                        int nidx = ny * w + nx;
                        if (labels[nidx] != 0) continue;
                        byte na = pixels[(y0 + ny) * stride + (x0 + nx) * 4 + 3];
                        if (na > 20) {
                            labels[nidx] = label;
                            q.Enqueue(nidx);
                        }
                    }
                }
                sizes.Add(count);
            }
        }

        if (sizes.Count <= 1) return;
        int maxSize = 0;
        for (int i = 1; i < sizes.Count; i++) {
            if (sizes[i] > maxSize) maxSize = sizes[i];
        }
        int threshold = (int)Math.Ceiling(maxSize * minRatio);

        int removed = 0;
        for (int ly = 0; ly < h; ly++) {
            int rs = (y0 + ly) * stride;
            for (int lx = 0; lx < w; lx++) {
                int lbl = labels[ly * w + lx];
                if (lbl > 0 && sizes[lbl] < threshold) {
                    pixels[rs + (x0 + lx) * 4 + 3] = 0;
                    removed++;
                }
            }
        }
        if (removed > 0) {
            Console.WriteLine("  [de-speckle] removed " + removed + " pixels (maxIsland=" + maxSize + ", thr=" + threshold + ")");
        }
    }

    private static void GetAlphaBounds(byte[] pixels, int stride, int x0, int y0, int x1, int y1, out int minX, out int minY, out int maxX, out int maxY) {
        minX = x1; minY = y1; maxX = -1; maxY = -1;
        for (int y = y0; y < y1; y++) {
            int rs = y * stride;
            for (int x = x0; x < x1; x++) {
                if (pixels[rs + x * 4 + 3] > 24) {
                    if (x < minX) minX = x;
                    if (y < minY) minY = y;
                    if (x > maxX) maxX = x;
                    if (y > maxY) maxY = y;
                }
            }
        }
    }

    private static void ApplyMaskPolys(byte[] pixels, int stride, int bx0, int by0, int bx1, int by1, MaskPoly[] polys) {
        if (polys == null || polys.Length == 0) return;
        float bw = Math.Max(1, bx1 - bx0);
        float bh = Math.Max(1, by1 - by0);

        foreach (var poly in polys) {
            float[] vx = new float[poly.X.Length];
            float[] vy = new float[poly.Y.Length];
            for (int i = 0; i < poly.X.Length; i++) {
                vx[i] = bx0 + poly.X[i] * bw;
                vy[i] = by0 + poly.Y[i] * bh;
            }
            float feather = poly.FeatherPx;
            for (int y = by0; y <= by1; y++) {
                int rs = y * stride;
                for (int x = bx0; x <= bx1; x++) {
                    int ai = rs + x * 4 + 3;
                    byte a = pixels[ai];
                    if (a == 0) continue;
                    bool inside = PointInPoly(x, y, vx, vy);
                    if (inside) {
                        if (feather > 0f) {
                            float d = MinDistToPolyEdge(x, y, vx, vy);
                            if (d < feather) {
                                float keep = 1f - (d / feather);
                                int na = (int)Math.Round(a * keep);
                                pixels[ai] = (byte)(na < 0 ? 0 : (na > 255 ? 255 : na));
                            } else {
                                pixels[ai] = 0;
                            }
                        } else {
                            pixels[ai] = 0;
                        }
                    }
                }
            }
        }
    }

    private static Bitmap SlimAlongAxis(Bitmap src, float angleDeg, float perpScale) {
        int pad = Math.Max(src.Width, src.Height);
        int cw = src.Width + pad * 2;
        int ch = src.Height + pad * 2;
        float cx = cw * 0.5f;
        float cy = ch * 0.5f;
        using (var work = new Bitmap(cw, ch, PixelFormat.Format32bppArgb)) {
            using (var g = Graphics.FromImage(work)) {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.SmoothingMode = SmoothingMode.HighQuality;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                g.CompositingQuality = CompositingQuality.HighQuality;
                g.TranslateTransform(cx, cy);
                g.RotateTransform(angleDeg);
                g.ScaleTransform(1.0f, perpScale);
                g.RotateTransform(-angleDeg);
                g.DrawImage(src, -src.Width * 0.5f, -src.Height * 0.5f, src.Width, src.Height);
            }
            var data = work.LockBits(new Rectangle(0, 0, cw, ch), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
            int stride = data.Stride;
            byte[] buf = new byte[Math.Abs(stride) * ch];
            Marshal.Copy(data.Scan0, buf, 0, buf.Length);
            work.UnlockBits(data);

            int minX = cw, minY = ch, maxX = -1, maxY = -1;
            for (int y = 0; y < ch; y++) {
                int rs = y * stride;
                for (int x = 0; x < cw; x++) {
                    if (buf[rs + x * 4 + 3] > 24) {
                        if (x < minX) minX = x;
                        if (y < minY) minY = y;
                        if (x > maxX) maxX = x;
                        if (y > maxY) maxY = y;
                    }
                }
            }
            if (maxX < minX || maxY < minY) return new Bitmap(src);
            int bpad = 4;
            int rx = Math.Max(0, minX - bpad);
            int ry = Math.Max(0, minY - bpad);
            int rw = Math.Min(cw - rx, (maxX - minX + 1) + bpad * 2);
            int rh = Math.Min(ch - ry, (maxY - minY + 1) + bpad * 2);
            var trimmed = new Bitmap(rw, rh, PixelFormat.Format32bppArgb);
            using (var tg = Graphics.FromImage(trimmed)) {
                tg.DrawImage(work, new Rectangle(0, 0, rw, rh), new Rectangle(rx, ry, rw, rh), GraphicsUnit.Pixel);
            }
            return trimmed;
        }
    }

    public static void ProcessCharacter(
        string charId,
        string inputPath,
        string outputDir,
        double splitYRatio,
        string keyColor,
        int maxDim,
        Dictionary<string, MaskPoly[]> masks,
        string[] flipXParts = null,
        float armSlimAngleDeg = 0f,
        float armSlimPerpScale = 1f
    ) {
        Console.WriteLine("=== Processing " + charId + " (" + keyColor + ", splitY=" + splitYRatio.ToString("0.000") + ") ===");
        Directory.CreateDirectory(outputDir);
        string[] names = { "head_idle", "head_hit", "body", "arm", "leg", "tail" };

        using (var src = new Bitmap(inputPath)) {
            int fullW = src.Width;
            int fullH = src.Height;

            using (var argb = new Bitmap(fullW, fullH, PixelFormat.Format32bppArgb)) {
                using (var g = Graphics.FromImage(argb)) {
                    g.DrawImage(src, 0, 0, fullW, fullH);
                }

                var rect = new Rectangle(0, 0, fullW, fullH);
                var data = argb.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
                int stride = data.Stride;
                int byteCount = Math.Abs(stride) * fullH;
                byte[] pixels = new byte[byteCount];
                Marshal.Copy(data.Scan0, pixels, 0, byteCount);

                bool isMagenta = string.Equals(keyColor, "Magenta", StringComparison.OrdinalIgnoreCase);

                for (int y = 0; y < fullH; y++) {
                    int rs = y * stride;
                    for (int x = 0; x < fullW; x++) {
                        int i = rs + x * 4;
                        int b = pixels[i];
                        int gr = pixels[i + 1];
                        int r = pixels[i + 2];

                        if (isMagenta) {
                            int minRB = Math.Min(r, b);
                            int magentaness = minRB - gr;
                            if (r > 140 && b > 140 && magentaness > 60) {
                                pixels[i + 3] = 0;
                                pixels[i] = (byte)gr;
                                pixels[i + 2] = (byte)gr;
                            } else if (magentaness > 14 && r > 95 && b > 95) {
                                double t = (magentaness - 14.0) / (60.0 - 14.0);
                                if (t > 1.0) t = 1.0;
                                int newAlpha = (int)Math.Round(255.0 * (1.0 - t));
                                pixels[i + 3] = (byte)Math.Max(0, newAlpha);
                                int cap = gr + 12;
                                if (pixels[i] > cap) pixels[i] = (byte)cap;
                                if (pixels[i + 2] > cap) pixels[i + 2] = (byte)cap;
                            }
                        } else {
                            int maxRB = Math.Max(r, b);
                            int greenness = gr - maxRB;
                            if (gr > 135 && greenness > 60) {
                                pixels[i + 3] = 0;
                                pixels[i + 1] = (byte)maxRB;
                            } else if (greenness > 14 && gr > 75) {
                                double t = (greenness - 14.0) / (60.0 - 14.0);
                                if (t > 1.0) t = 1.0;
                                int newAlpha = (int)Math.Round(255.0 * (1.0 - t));
                                pixels[i + 3] = (byte)Math.Max(0, newAlpha);
                                pixels[i + 1] = (byte)Math.Min(gr, maxRB + 6);
                            }
                        }
                    }
                }

                int cols = 3;
                int rows = 2;
                int cellW = fullW / cols;
                int splitY = (int)Math.Round(fullH * splitYRatio);

                int idx = 0;
                for (int ry = 0; ry < rows; ry++) {
                    int y0 = (ry == 0) ? 0 : splitY;
                    int y1 = (ry == 0) ? splitY : fullH;
                    for (int cx = 0; cx < cols; cx++) {
                        string part = names[idx++];
                        int x0 = cx * cellW;
                        int x1 = (cx == cols - 1) ? fullW : (x0 + cellW);

                        // De-speckle for solid body parts (NOT tail, so aura sparks/lightning remain intact)
                        if (part != "tail") {
                            KeepMainIslands(pixels, stride, x0, y0, x1, y1, 0.025);
                        }

                        int minX, minY, maxX, maxY;
                        GetAlphaBounds(pixels, stride, x0, y0, x1, y1, out minX, out minY, out maxX, out maxY);
                        if (maxX < minX || maxY < minY) {
                            Console.WriteLine("  WARNING: empty cell for " + part);
                            continue;
                        }

                        // Apply part-specific cleanup polygon masks in normalized local bbox coordinates
                        if (masks != null && masks.ContainsKey(part)) {
                            ApplyMaskPolys(pixels, stride, minX, minY, maxX, maxY, masks[part]);
                            // De-speckle again in case a mask clipped off a tiny stray sliver
                            if (part != "tail") {
                                KeepMainIslands(pixels, stride, x0, y0, x1, y1, 0.025);
                            }
                            GetAlphaBounds(pixels, stride, x0, y0, x1, y1, out minX, out minY, out maxX, out maxY);
                        }

                        int pad = 4;
                        int cropX = Math.Max(x0, minX - pad);
                        int cropY = Math.Max(y0, minY - pad);
                        int cropW = Math.Min(x1 - cropX, (maxX - minX + 1) + pad * 2);
                        int cropH = Math.Min(y1 - cropY, (maxY - minY + 1) + pad * 2);

                        // Copy pixels into argb temporarily and save this part
                        Marshal.Copy(pixels, 0, data.Scan0, byteCount);
                        argb.UnlockBits(data);

                        using (var rawBmp = new Bitmap(cropW, cropH, PixelFormat.Format32bppArgb)) {
                            using (var og = Graphics.FromImage(rawBmp)) {
                                og.DrawImage(argb, new Rectangle(0, 0, cropW, cropH), new Rectangle(cropX, cropY, cropW, cropH), GraphicsUnit.Pixel);
                            }
                            Bitmap outBmp = rawBmp;
                            bool ownsOut = false;
                            string slimTag = "";
                            if (part == "arm" && armSlimPerpScale > 0f && armSlimPerpScale < 0.999f) {
                                outBmp = SlimAlongAxis(rawBmp, armSlimAngleDeg, armSlimPerpScale);
                                ownsOut = true;
                                slimTag = string.Format(" [slim {0:0.00}@{1:0.0}deg]", armSlimPerpScale, armSlimAngleDeg);
                            }
                            try {
                                bool doFlip = flipXParts != null && Array.IndexOf(flipXParts, part) >= 0;
                                if (doFlip) {
                                    outBmp.RotateFlip(RotateFlipType.RotateNoneFlipX);
                                }
                                int ow = outBmp.Width;
                                int oh = outBmp.Height;
                                string outPath = Path.Combine(outputDir, part + ".png");
                                string flipTag = doFlip ? " [flipX]" : "";
                                if (maxDim > 0 && Math.Max(ow, oh) > maxDim) {
                                    double s = (double)maxDim / Math.Max(ow, oh);
                                    int tw = Math.Max(1, (int)Math.Round(ow * s));
                                    int th = Math.Max(1, (int)Math.Round(oh * s));
                                    using (var resized = new Bitmap(tw, th, PixelFormat.Format32bppArgb)) {
                                        using (var rg = Graphics.FromImage(resized)) {
                                            rg.InterpolationMode = InterpolationMode.HighQualityBicubic;
                                            rg.SmoothingMode = SmoothingMode.HighQuality;
                                            rg.PixelOffsetMode = PixelOffsetMode.HighQuality;
                                            rg.CompositingQuality = CompositingQuality.HighQuality;
                                            rg.DrawImage(outBmp, 0, 0, tw, th);
                                        }
                                        resized.Save(outPath, ImageFormat.Png);
                                        Console.WriteLine(string.Format("  {0}.png -> {1}x{2} (src {3}x{4}){5}{6}", part, tw, th, ow, oh, flipTag, slimTag));
                                    }
                                } else {
                                    outBmp.Save(outPath, ImageFormat.Png);
                                    Console.WriteLine(string.Format("  {0}.png -> {1}x{2}{3}{4}", part, ow, oh, flipTag, slimTag));
                                }
                            } finally {
                                if (ownsOut) outBmp.Dispose();
                            }
                        }

                        // Re-lock for next cell
                        data = argb.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
                        Marshal.Copy(data.Scan0, pixels, 0, byteCount);
                    }
                }

                argb.UnlockBits(data);
            }
        }
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing

function New-MaskPoly([float[]]$xs, [float[]]$ys, [float]$feather = 2.0) {
    return [MaskPoly]::new($xs, $ys, $feather)
}

$refsDir = Join-Path $ProjectRoot '参考图'
$rigsDir = Join-Path $ProjectRoot 'public\assets\rigs'

# 1. deepseek: erase outer dark-blue puff sleeves on body (keep white ruffled shoulder straps & wide skirt below)
$dsMasks = New-Object 'System.Collections.Generic.Dictionary[string,MaskPoly[]]'
$dsMasks['body'] = @(
    (New-MaskPoly @(0.08, 0.265, 0.295, 0.305, 0.28, 0.08) @(0.17, 0.17, 0.30, 0.41, 0.485, 0.485) 2.5),
    (New-MaskPoly @(0.735, 0.92, 0.92, 0.72, 0.695, 0.705) @(0.17, 0.17, 0.48, 0.48, 0.40, 0.29) 2.5)
)
[RigRebuilder]::ProcessCharacter('deepseek', (Join-Path $refsDir 'deepseek-parts.jpeg'), (Join-Path $rigsDir 'deepseek'), 0.635, 'Green', $MaxDim, $dsMasks, @('head_idle', 'head_hit', 'body', 'leg'))

# 2. gemini: erase both hoodie long sleeves + slim arm orthogonally to 0.74x along its 38.6deg axis
$gmMasks = New-Object 'System.Collections.Generic.Dictionary[string,MaskPoly[]]'
$gmMasks['body'] = @(
    (New-MaskPoly @(0.00, 0.255, 0.275, 0.255, 0.21, 0.00) @(0.235, 0.235, 0.38, 0.56, 0.755, 0.755) 2.5),
    (New-MaskPoly @(0.745, 1.00, 1.00, 0.81, 0.78, 0.76) @(0.22, 0.22, 0.755, 0.755, 0.56, 0.38) 2.5)
)
[RigRebuilder]::ProcessCharacter('gemini', (Join-Path $refsDir 'Gemini_parts.jpeg'), (Join-Path $rigsDir 'gemini'), 0.640, 'Green', $MaxDim, $gmMasks, $null, 38.6, 0.74)

# 3. chatgpt: fix SplitYRatio to 0.675 (hair ends ~66.5%) + Magenta chroma key + main island filter
$cgMasks = New-Object 'System.Collections.Generic.Dictionary[string,MaskPoly[]]'
[RigRebuilder]::ProcessCharacter('chatgpt', (Join-Path $refsDir 'Gpt_parts.jpeg'), (Join-Path $rigsDir 'chatgpt'), 0.675, 'Magenta', $MaxDim, $cgMasks)

# 4. gojo: gently trim only lower protruding neck on heads + smooth protruding left back armhole on body
$gjMasks = New-Object 'System.Collections.Generic.Dictionary[string,MaskPoly[]]'
$gjHeadMask = @(
    (New-MaskPoly @(0.00, 1.00, 1.00, 0.00) @(0.945, 0.945, 1.01, 1.01) 3.0)
)
$gjMasks['head_idle'] = $gjHeadMask
$gjMasks['head_hit'] = $gjHeadMask
$gjMasks['body'] = @(
    (New-MaskPoly @(0.00, 0.185, 0.16, 0.135, 0.11, 0.00) @(0.14, 0.17, 0.28, 0.40, 0.53, 0.53) 2.5)
)
[RigRebuilder]::ProcessCharacter('gojo', (Join-Path $refsDir 'gojo_parts.jpeg'), (Join-Path $rigsDir 'gojo'), 0.630, 'Green', $MaxDim, $gjMasks)

# 5. sukuna: gently trim only protruding neck below chin tattoo + smooth protruding left back armhole on body
$skMasks = New-Object 'System.Collections.Generic.Dictionary[string,MaskPoly[]]'
$skHeadMask = @(
    (New-MaskPoly @(0.00, 1.00, 1.00, 0.00) @(0.948, 0.948, 1.01, 1.01) 3.0)
)
$skMasks['head_idle'] = $skHeadMask
$skMasks['head_hit'] = $skHeadMask
$skMasks['body'] = @(
    (New-MaskPoly @(0.00, 0.205, 0.165, 0.135, 0.105, 0.00) @(0.10, 0.14, 0.26, 0.38, 0.50, 0.50) 2.5)
)
[RigRebuilder]::ProcessCharacter('sukuna', (Join-Path $refsDir 'sukuna_parts.jpeg'), (Join-Path $rigsDir 'sukuna'), 0.630, 'Green', $MaxDim, $skMasks)

# 6. yuji: erase left & right short sleeve stubs below red hood collar on body (smooth taper to waist)
$yjMasks = New-Object 'System.Collections.Generic.Dictionary[string,MaskPoly[]]'
$yjMasks['body'] = @(
    (New-MaskPoly @(0.00, 0.20, 0.215, 0.18, 0.125, 0.00) @(0.225, 0.225, 0.35, 0.46, 0.56, 0.56) 2.5),
    (New-MaskPoly @(0.85, 1.00, 1.00, 0.91, 0.86) @(0.24, 0.24, 0.56, 0.56, 0.38) 2.5)
)
[RigRebuilder]::ProcessCharacter('yuji', (Join-Path $refsDir 'yuji_parts.jpeg'), (Join-Path $rigsDir 'yuji'), 0.630, 'Green', $MaxDim, $yjMasks)

Write-Host "All 6 characters rebuilt successfully." -ForegroundColor Green
