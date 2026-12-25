param(
    [Parameter(Mandatory=$true)][string]$InputPath,
    [Parameter(Mandatory=$true)][string]$OutputDir,
    [string[]]$Names = @('head_idle', 'head_hit', 'body', 'arm', 'leg', 'tail'),
    [int]$Rows = 2,
    [int]$Cols = 3,
    [double]$SplitYRatio = 0.63,
    [ValidateSet('Green', 'Magenta')][string]$KeyColor = 'Green',
    [int]$MaxDim = 280
)

Add-Type -AssemblyName System.Drawing

if (-not (Test-Path $InputPath)) {
    throw "Input file not found: $InputPath"
}
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

# 使用 C# 内联代码高速处理像素（比纯 PowerShell 循环快 50 倍以上）
$csharp = @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class ChromaKeyExtractor {
    public static void ExtractGrid(string inputPath, string outputDir, string[] names, int rows, int cols, double splitYRatio, string keyColor, int maxDim) {
        using (var src = new Bitmap(inputPath)) {
            int fullW = src.Width;
            int fullH = src.Height;

            using (var argb = new Bitmap(fullW, fullH, PixelFormat.Format32bppArgb)) {
                using (var g = Graphics.FromImage(argb)) {
                    g.DrawImage(src, 0, 0, fullW, fullH);
                }

                var rect = new Rectangle(0, 0, fullW, fullH);
                var data = argb.LockBits(rect, ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
                int fullStride = data.Stride;
                int byteCount = Math.Abs(fullStride) * fullH;
                byte[] pixels = new byte[byteCount];
                Marshal.Copy(data.Scan0, pixels, 0, byteCount);
                bool isMagenta = string.Equals(keyColor, "Magenta", StringComparison.OrdinalIgnoreCase);

                for (int y = 0; y < fullH; y++) {
                    int rowStart = y * fullStride;
                    for (int x = 0; x < fullW; x++) {
                        int i = rowStart + x * 4;
                        int b = pixels[i];
                        int gr = pixels[i + 1];
                        int r = pixels[i + 2];

                        if (isMagenta) {
                            int minRB = Math.Min(r, b);
                            int magentaness = minRB - gr;
                            if (r > 140 && b > 140 && magentaness > 62) {
                                pixels[i + 3] = 0;
                                pixels[i] = (byte)gr;
                                pixels[i + 2] = (byte)gr;
                            } else if (magentaness > 14 && r > 95 && b > 95) {
                                double t = (magentaness - 14.0) / (62.0 - 14.0);
                                if (t > 1.0) t = 1.0;
                                int newAlpha = (int)Math.Round(255.0 * (1.0 - t));
                                if (newAlpha < 0) newAlpha = 0;
                                pixels[i + 3] = (byte)newAlpha;
                                // 去品红溢色 (Despill)
                                int cap = gr + 12;
                                if (pixels[i] > cap) pixels[i] = (byte)cap;
                                if (pixels[i + 2] > cap) pixels[i + 2] = (byte)cap;
                            }
                        } else {
                            int maxRB = Math.Max(r, b);
                            int greenness = gr - maxRB;

                            if (gr > 135 && greenness > 62) {
                                pixels[i + 3] = 0;
                                pixels[i + 1] = (byte)maxRB;
                            } else if (greenness > 14 && gr > 75) {
                                double t = (greenness - 14.0) / (62.0 - 14.0);
                                if (t > 1.0) t = 1.0;
                                int newAlpha = (int)Math.Round(255.0 * (1.0 - t));
                                if (newAlpha < 0) newAlpha = 0;
                                pixels[i + 3] = (byte)newAlpha;
                                pixels[i + 1] = (byte)Math.Min(gr, maxRB + 6);
                            }
                        }
                    }
                }

                Marshal.Copy(pixels, 0, data.Scan0, byteCount);
                argb.UnlockBits(data);

                int cellW = fullW / cols;
                int splitY = (rows == 2) ? (int)(fullH * splitYRatio) : (fullH / rows);
                int idx = 0;

                for (int ry = 0; ry < rows; ry++) {
                    int y0 = (rows == 2) ? (ry == 0 ? 0 : splitY) : (ry * (fullH / rows));
                    int y1 = (rows == 2) ? (ry == 0 ? splitY : fullH) : ((ry == rows - 1) ? fullH : ((ry + 1) * (fullH / rows)));
                    for (int cx = 0; cx < cols; cx++) {
                        if (idx >= names.Length) break;
                        int x0 = cx * cellW;
                        int x1 = (cx == cols - 1) ? fullW : (x0 + cellW);

                        int minX = x1, minY = y1, maxX = -1, maxY = -1;
                        for (int y = y0; y < y1; y++) {
                            int rs = y * fullStride;
                            for (int x = x0; x < x1; x++) {
                                byte a = pixels[rs + x * 4 + 3];
                                if (a > 24) {
                                    if (x < minX) minX = x;
                                    if (y < minY) minY = y;
                                    if (x > maxX) maxX = x;
                                    if (y > maxY) maxY = y;
                                }
                            }
                        }

                        if (maxX >= minX && maxY >= minY) {
                            int pad = 4;
                            int cropX = Math.Max(x0, minX - pad);
                            int cropY = Math.Max(y0, minY - pad);
                            int cropW = Math.Min(x1 - cropX, (maxX - minX + 1) + pad * 2);
                            int cropH = Math.Min(y1 - cropY, (maxY - minY + 1) + pad * 2);

                            using (var outBmp = new Bitmap(cropW, cropH, PixelFormat.Format32bppArgb)) {
                                using (var og = Graphics.FromImage(outBmp)) {
                                    og.DrawImage(argb, new Rectangle(0, 0, cropW, cropH), new Rectangle(cropX, cropY, cropW, cropH), GraphicsUnit.Pixel);
                                }
                                string outPath = System.IO.Path.Combine(outputDir, names[idx] + ".png");
                                if (maxDim > 0 && Math.Max(cropW, cropH) > maxDim) {
                                    double s = (double)maxDim / Math.Max(cropW, cropH);
                                    int tw = Math.Max(1, (int)Math.Round(cropW * s));
                                    int th = Math.Max(1, (int)Math.Round(cropH * s));
                                    using (var resized = new Bitmap(tw, th, PixelFormat.Format32bppArgb)) {
                                        using (var rg = Graphics.FromImage(resized)) {
                                            rg.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                                            rg.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.HighQuality;
                                            rg.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
                                            rg.CompositingQuality = System.Drawing.Drawing2D.CompositingQuality.HighQuality;
                                            rg.DrawImage(outBmp, 0, 0, tw, th);
                                        }
                                        resized.Save(outPath, ImageFormat.Png);
                                        Console.WriteLine(string.Format("Saved {0}.png ({1}x{2} <- {3}x{4})", names[idx], tw, th, cropW, cropH));
                                    }
                                } else {
                                    outBmp.Save(outPath, ImageFormat.Png);
                                    Console.WriteLine(string.Format("Saved {0}.png ({1}x{2})", names[idx], cropW, cropH));
                                }
                            }
                        }
                        idx++;
                    }
                }
            }
        }
    }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing
[ChromaKeyExtractor]::ExtractGrid($InputPath, $OutputDir, $Names, $Rows, $Cols, $SplitYRatio, $KeyColor, $MaxDim)
