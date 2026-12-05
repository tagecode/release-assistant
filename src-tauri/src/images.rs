use base64::Engine;
use image::{
    codecs::{jpeg::JpegEncoder, png::PngEncoder},
    imageops::FilterType,
    DynamicImage, GenericImageView, ImageEncoder, ImageFormat, Rgba, RgbaImage,
};
use serde::Serialize;
use std::{
    fs,
    io::{Cursor, Write},
    path::{Path, PathBuf},
};

const PNG_FAST: image::codecs::png::CompressionType = image::codecs::png::CompressionType::Fast;

fn decode(image_base64: &str) -> Result<DynamicImage, String> {
    let data = base64::engine::general_purpose::STANDARD
        .decode(image_base64)
        .map_err(|e| format!("Base64 解码失败: {e}"))?;
    image::load_from_memory(&data).map_err(|e| format!("图片加载失败: {e}"))
}

fn encode(
    img: &DynamicImage,
    format: &str,
    quality: u8,
) -> Result<(Vec<u8>, &'static str), String> {
    let mut buffer = Vec::new();
    let mime = match format {
        "image/jpeg" | "jpg" | "jpeg" => {
            let rgb = img.to_rgb8();
            let mut cursor = Cursor::new(&mut buffer);
            JpegEncoder::new_with_quality(&mut cursor, quality)
                .encode(
                    &rgb,
                    img.width(),
                    img.height(),
                    image::ExtendedColorType::Rgb8,
                )
                .map_err(|e| format!("JPEG 编码失败: {e}"))?;
            "image/jpeg"
        }
        "image/webp" | "webp" => {
            img.write_to(&mut Cursor::new(&mut buffer), ImageFormat::WebP)
                .map_err(|e| format!("WebP 编码失败: {e}"))?;
            "image/webp"
        }
        _ => {
            let mut cursor = Cursor::new(&mut buffer);
            PngEncoder::new_with_quality(
                &mut cursor,
                PNG_FAST,
                image::codecs::png::FilterType::Adaptive,
            )
            .write_image(
                img.to_rgba8().as_raw(),
                img.width(),
                img.height(),
                image::ExtendedColorType::Rgba8,
            )
            .map_err(|e| format!("PNG 编码失败: {e}"))?;
            "image/png"
        }
    };
    Ok((buffer, mime))
}

fn data_url(img: &DynamicImage, format: &str, quality: u8) -> Result<String, String> {
    let (bytes, mime) = encode(img, format, quality)?;
    Ok(format!(
        "data:{mime};base64,{}",
        base64::engine::general_purpose::STANDARD.encode(bytes)
    ))
}

fn parse_hex_color(value: &str) -> Result<Rgba<u8>, String> {
    let hex = value.trim().trim_start_matches('#');
    let parse = |s: &str| u8::from_str_radix(s, 16).map_err(|_| format!("颜色格式无效: {value}"));
    match hex.len() {
        6 => Ok(Rgba([
            parse(&hex[0..2])?,
            parse(&hex[2..4])?,
            parse(&hex[4..6])?,
            255,
        ])),
        8 => Ok(Rgba([
            parse(&hex[0..2])?,
            parse(&hex[2..4])?,
            parse(&hex[4..6])?,
            parse(&hex[6..8])?,
        ])),
        _ => Err(format!("颜色格式无效，应为 #RRGGBB 或 #RRGGBBAA: {value}")),
    }
}

fn fill_rgba(img: &mut RgbaImage, color: Rgba<u8>) {
    for pixel in img.pixels_mut() {
        *pixel = color;
    }
}

fn flatten(img: &DynamicImage, color: Rgba<u8>) -> RgbaImage {
    let mut canvas = RgbaImage::new(img.width(), img.height());
    fill_rgba(&mut canvas, color);
    image::imageops::overlay(&mut canvas, &img.to_rgba8(), 0, 0);
    canvas
}

fn square(img: &DynamicImage) -> DynamicImage {
    let (w, h) = img.dimensions();
    let side = w.min(h);
    let x = (w - side) / 2;
    let y = (h - side) / 2;
    DynamicImage::ImageRgba8(img.view(x, y, side, side).to_image())
}

fn resize_square(img: &DynamicImage, size: u32) -> DynamicImage {
    DynamicImage::ImageRgba8(image::imageops::resize(
        img,
        size,
        size,
        FilterType::Lanczos3,
    ))
}

fn rounded_inside(x: f64, y: f64, w: f64, h: f64, r: f64) -> bool {
    if r <= 0.0 {
        return true;
    }
    let r = r.min(w.min(h) / 2.0);
    let nearest_x = x.clamp(r, w - r);
    let nearest_y = y.clamp(r, h - r);
    let dx = x - nearest_x;
    let dy = y - nearest_y;
    dx * dx + dy * dy <= r * r
}

/// Anti-aliased rounded-rectangle mask. `r == min(w,h)/2` produces a circle.
fn rounded_mask(width: u32, height: u32, radius: u32) -> Vec<u8> {
    let mut mask = vec![255u8; (width * height) as usize];
    if radius == 0 {
        return mask;
    }
    let w = width as f64;
    let h = height as f64;
    let r = radius.min(width.min(height) / 2) as f64;
    let samples = 16u32;
    for y in 0..height {
        for x in 0..width {
            // Only pixels near a corner/edge can be partially outside.
            let near_edge =
                (x as f64) < r || (y as f64) < r || (x as f64) >= w - r || (y as f64) >= h - r;
            if !near_edge {
                continue;
            }
            let mut hits = 0u32;
            for sy in 0..4u32 {
                for sx in 0..4u32 {
                    let px = x as f64 + (sx as f64 + 0.5) / 4.0;
                    let py = y as f64 + (sy as f64 + 0.5) / 4.0;
                    if rounded_inside(px, py, w, h, r) {
                        hits += 1;
                    }
                }
            }
            mask[(y * width + x) as usize] = ((hits * 255) / samples) as u8;
        }
    }
    mask
}

fn apply_rounded(img: &DynamicImage, radius: u32) -> DynamicImage {
    let (w, h) = img.dimensions();
    let mut rgba = img.to_rgba8();
    let mask = rounded_mask(w, h, radius);
    for (i, pixel) in rgba.pixels_mut().enumerate() {
        let alpha = pixel[3] as u16 * mask[i] as u16 / 255;
        pixel[3] = alpha as u8;
    }
    DynamicImage::ImageRgba8(rgba)
}

fn render(
    source: &DynamicImage,
    size: u32,
    padding_percent: u32,
    radius_percent: u32,
    background: Option<Rgba<u8>>,
) -> DynamicImage {
    let padding = (size as u64 * padding_percent as u64 / 100) as u32;
    let content = size.saturating_sub(padding * 2).max(1);
    let scaled = resize_square(source, content);
    let mut canvas = RgbaImage::new(size, size);
    if let Some(bg) = background {
        fill_rgba(&mut canvas, bg);
    }
    image::imageops::overlay(&mut canvas, &scaled, padding as i64, padding as i64);
    if radius_percent > 0 {
        let radius = (size as u64 * radius_percent as u64 / 100) as u32;
        apply_rounded(&DynamicImage::ImageRgba8(canvas), radius)
    } else {
        DynamicImage::ImageRgba8(canvas)
    }
}

fn render_foreground(source: &DynamicImage, size: u32) -> DynamicImage {
    // Adaptive icons use a 108dp canvas with a 72dp safe zone.
    let content = (size as u64 * 72 / 108) as u32;
    let scaled = resize_square(source, content.max(1));
    let mut canvas = RgbaImage::new(size, size);
    let offset = ((size - content) / 2) as i64;
    image::imageops::overlay(&mut canvas, &scaled, offset, offset);
    DynamicImage::ImageRgba8(canvas)
}

fn monochrome(source: &DynamicImage, size: u32) -> DynamicImage {
    let scaled = resize_square(source, size).to_rgba8();
    let mut out = RgbaImage::new(size, size);
    let has_alpha = scaled.pixels().any(|p| p[3] < 250);
    for (x, y, pixel) in scaled.enumerate_pixels() {
        let luma =
            (0.2126 * pixel[0] as f32 + 0.7152 * pixel[1] as f32 + 0.0722 * pixel[2] as f32) as u8;
        let alpha = if has_alpha { pixel[3] } else { 255 - luma };
        out.put_pixel(x, y, Rgba([255, 255, 255, alpha]));
    }
    DynamicImage::ImageRgba8(out)
}

fn write_png(path: &Path, img: &DynamicImage) -> Result<Vec<u8>, String> {
    let (bytes, _) = encode(img, "png", 100)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("创建目录失败 {}: {e}", parent.display()))?;
    }
    fs::write(path, &bytes).map_err(|e| format!("写入失败 {}: {e}", path.display()))?;
    Ok(bytes)
}

fn write_png_rgb(path: &Path, img: &DynamicImage) -> Result<Vec<u8>, String> {
    let rgb = img.to_rgb8();
    let mut bytes = Vec::new();
    PngEncoder::new_with_quality(
        &mut Cursor::new(&mut bytes),
        PNG_FAST,
        image::codecs::png::FilterType::Adaptive,
    )
    .write_image(
        rgb.as_raw(),
        rgb.width(),
        rgb.height(),
        image::ExtendedColorType::Rgb8,
    )
    .map_err(|e| format!("PNG 编码失败: {e}"))?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("创建目录失败 {}: {e}", parent.display()))?;
    }
    fs::write(path, &bytes).map_err(|e| format!("写入失败 {}: {e}", path.display()))?;
    Ok(bytes)
}

fn push_ios_file(
    files: &mut Vec<IconFile>,
    dir: &Path,
    relative: &str,
    label: &str,
    size: u32,
    img: &DynamicImage,
    preview: bool,
) -> Result<(), String> {
    let path = dir.join(relative);
    let bytes = write_png_rgb(&path, img)?;
    files.push(IconFile {
        path: path.to_string_lossy().into_owned(),
        label: label.to_string(),
        size,
        url: if preview {
            Some(format!(
                "data:image/png;base64,{}",
                base64::engine::general_purpose::STANDARD.encode(bytes)
            ))
        } else {
            None
        },
    });
    Ok(())
}

pub fn resize(
    image_base64: &str,
    target_width: u32,
    target_height: u32,
    mode: &str,
    output_format: &str,
    quality: u8,
) -> Result<String, String> {
    if target_width == 0 || target_height == 0 {
        return Err("目标尺寸必须大于 0".into());
    }
    if target_width > 10_000 || target_height > 10_000 {
        return Err("目标尺寸不能超过 10000px".into());
    }
    let img = decode(image_base64)?;
    let (ow, oh) = img.dimensions();

    let output = match mode {
        "fit" => {
            let ratio = (target_width as f64 / ow as f64).min(target_height as f64 / oh as f64);
            let nw = ((ow as f64 * ratio).round() as u32).max(1);
            let nh = ((oh as f64 * ratio).round() as u32).max(1);
            let resized = image::imageops::resize(&img, nw, nh, FilterType::Lanczos3);
            let mut canvas = RgbaImage::new(target_width, target_height);
            image::imageops::overlay(
                &mut canvas,
                &resized,
                ((target_width - nw) / 2) as i64,
                ((target_height - nh) / 2) as i64,
            );
            DynamicImage::ImageRgba8(canvas)
        }
        "fill" => {
            let ratio = (target_width as f64 / ow as f64).max(target_height as f64 / oh as f64);
            let nw = ((ow as f64 * ratio).round() as u32).max(target_width);
            let nh = ((oh as f64 * ratio).round() as u32).max(target_height);
            let resized = image::imageops::resize(&img, nw, nh, FilterType::Lanczos3);
            let x = (nw - target_width) / 2;
            let y = (nh - target_height) / 2;
            DynamicImage::ImageRgba8(resized.view(x, y, target_width, target_height).to_image())
        }
        "stretch" => DynamicImage::ImageRgba8(image::imageops::resize(
            &img,
            target_width,
            target_height,
            FilterType::Lanczos3,
        )),
        _ => return Err(format!("未知的调整模式: {mode}")),
    };

    data_url(&output, output_format, quality)
}

#[allow(clippy::too_many_arguments)]
pub fn radius(
    image_base64: &str,
    radius: u32,
    radius_percent: Option<u32>,
    circle: Option<bool>,
    background: Option<String>,
    output_format: &str,
    quality: u8,
) -> Result<String, String> {
    let img = decode(image_base64)?;
    let (w, h) = img.dimensions();
    let mut r = radius;
    if let Some(percent) = radius_percent {
        r = (w.min(h) as u64 * percent.min(100) as u64 / 100) as u32;
    }
    if circle.unwrap_or(false) {
        r = w.min(h) / 2;
    }
    r = r.min(w.min(h) / 2);

    let rgba = img.to_rgba8();
    let mut rounded = DynamicImage::ImageRgba8(rgba);
    let is_jpeg = matches!(output_format, "image/jpeg" | "jpg" | "jpeg");
    if is_jpeg || background.as_deref().is_some_and(|v| !v.trim().is_empty()) {
        let color = match background.as_deref() {
            Some(value) if !value.trim().is_empty() => parse_hex_color(value)?,
            _ => Rgba([255, 255, 255, 255]),
        };
        rounded = DynamicImage::ImageRgba8(flatten(&rounded, color));
    }
    let rounded = apply_rounded(&rounded, r);
    data_url(&rounded, output_format, quality)
}

#[derive(Debug, Clone, Serialize)]
pub struct IconFile {
    pub path: String,
    pub label: String,
    pub size: u32,
    pub url: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct IconPackResult {
    pub output_dir: String,
    pub zip_path: String,
    pub files: Vec<IconFile>,
    pub warnings: Vec<String>,
}

fn push_file(
    files: &mut Vec<IconFile>,
    dir: &Path,
    relative: &str,
    label: &str,
    size: u32,
    img: &DynamicImage,
    preview: bool,
) -> Result<(), String> {
    let path = dir.join(relative);
    let bytes = write_png(&path, img)?;
    files.push(IconFile {
        path: path.to_string_lossy().into_owned(),
        label: label.to_string(),
        size,
        url: if preview {
            Some(format!(
                "data:image/png;base64,{}",
                base64::engine::general_purpose::STANDARD.encode(bytes)
            ))
        } else {
            None
        },
    });
    Ok(())
}

fn push_meta_file(files: &mut Vec<IconFile>, path: &Path, label: &str) {
    files.push(IconFile {
        path: path.to_string_lossy().into_owned(),
        label: label.to_string(),
        size: 0,
        url: None,
    });
}

fn ios_specs() -> Vec<(&'static str, u32, &'static str, &'static str, &'static str)> {
    vec![
        ("Icon-20@2x.png", 40, "20x20", "2x", "iphone"),
        ("Icon-20@3x.png", 60, "20x20", "3x", "iphone"),
        ("Icon-29@2x.png", 58, "29x29", "2x", "iphone"),
        ("Icon-29@3x.png", 87, "29x29", "3x", "iphone"),
        ("Icon-40@2x.png", 80, "40x40", "2x", "iphone"),
        ("Icon-40@3x.png", 120, "40x40", "3x", "iphone"),
        ("Icon-60@2x.png", 120, "60x60", "2x", "iphone"),
        ("Icon-60@3x.png", 180, "60x60", "3x", "iphone"),
        ("Icon-20-ipad@1x.png", 20, "20x20", "1x", "ipad"),
        ("Icon-20-ipad@2x.png", 40, "20x20", "2x", "ipad"),
        ("Icon-29-ipad@1x.png", 29, "29x29", "1x", "ipad"),
        ("Icon-29-ipad@2x.png", 58, "29x29", "2x", "ipad"),
        ("Icon-40-ipad@1x.png", 40, "40x40", "1x", "ipad"),
        ("Icon-40-ipad@2x.png", 80, "40x40", "2x", "ipad"),
        ("Icon-76@2x.png", 152, "76x76", "2x", "ipad"),
        ("Icon-83.5@2x.png", 167, "83.5x83.5", "2x", "ipad"),
        ("Icon-1024.png", 1024, "1024x1024", "1x", "ios-marketing"),
    ]
}

fn write_ios(
    source: &DynamicImage,
    dir: &Path,
    background: Rgba<u8>,
    files: &mut Vec<IconFile>,
) -> Result<(), String> {
    let appicon = dir.join("ios/AppIcon.appiconset");
    fs::create_dir_all(&appicon).map_err(|e| format!("创建目录失败: {e}"))?;
    let mut images = Vec::new();
    for (name, size, logical, scale, idiom) in ios_specs() {
        let img = render(source, size, 0, 0, Some(background));
        push_ios_file(
            files,
            &appicon,
            name,
            &format!("iOS {logical} @{scale} ({idiom})"),
            size,
            &img,
            name == "Icon-1024.png",
        )?;
        images.push(serde_json::json!({
            "filename": name,
            "idiom": idiom,
            "scale": scale,
            "size": logical,
        }));
    }
    let contents = serde_json::json!({
        "images": images,
        "info": { "author": "xcode", "version": 1 }
    });
    let contents_path = appicon.join("Contents.json");
    fs::write(
        &contents_path,
        serde_json::to_vec_pretty(&contents).map_err(|e| e.to_string())?,
    )
    .map_err(|e| format!("写入 Contents.json 失败: {e}"))?;
    push_meta_file(files, &contents_path, "iOS Contents.json");
    Ok(())
}

fn write_android(
    source: &DynamicImage,
    dir: &Path,
    background: Rgba<u8>,
    files: &mut Vec<IconFile>,
) -> Result<(), String> {
    let res = dir.join("android/res");
    let densities = [
        ("mdpi", 48u32),
        ("hdpi", 72),
        ("xhdpi", 96),
        ("xxhdpi", 144),
        ("xxxhdpi", 192),
    ];
    for (density, size) in densities {
        let legacy = render(source, size, 0, 0, Some(background));
        push_file(
            files,
            &res,
            &format!("mipmap-{density}/ic_launcher.png"),
            &format!("Android legacy {density}"),
            size,
            &legacy,
            density == "xxxhdpi",
        )?;
        let round = render(source, size, 0, 50, Some(background));
        push_file(
            files,
            &res,
            &format!("mipmap-{density}/ic_launcher_round.png"),
            &format!("Android round {density}"),
            size,
            &round,
            false,
        )?;
    }
    let adaptive_sizes = [
        ("mdpi", 108u32),
        ("hdpi", 162),
        ("xhdpi", 216),
        ("xxhdpi", 324),
        ("xxxhdpi", 432),
    ];
    for (density, size) in adaptive_sizes {
        let fg = render_foreground(source, size);
        push_file(
            files,
            &res,
            &format!("mipmap-{density}/ic_launcher_foreground.png"),
            &format!("Android adaptive foreground {density}"),
            size,
            &fg,
            density == "xxxhdpi",
        )?;
        let mono = monochrome(source, size);
        push_file(
            files,
            &res,
            &format!("mipmap-{density}/ic_launcher_monochrome.png"),
            &format!("Android monochrome {density}"),
            size,
            &mono,
            false,
        )?;
    }
    let fg = render_foreground(source, 432);
    push_file(
        files,
        &res,
        "drawable/ic_launcher_foreground.png",
        "Android adaptive foreground (drawable)",
        432,
        &fg,
        false,
    )?;
    let anydpi = res.join("mipmap-anydpi-v26");
    fs::create_dir_all(&anydpi).map_err(|e| format!("创建目录失败: {e}"))?;
    let xml = r#"<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />
</adaptive-icon>
"#;
    fs::write(anydpi.join("ic_launcher.xml"), xml).map_err(|e| e.to_string())?;
    fs::write(anydpi.join("ic_launcher_round.xml"), xml).map_err(|e| e.to_string())?;
    push_meta_file(
        files,
        &anydpi.join("ic_launcher.xml"),
        "Android adaptive icon XML",
    );
    push_meta_file(
        files,
        &anydpi.join("ic_launcher_round.xml"),
        "Android adaptive round XML",
    );
    let values = res.join("values");
    fs::create_dir_all(&values).map_err(|e| format!("创建目录失败: {e}"))?;
    let values_path = values.join("ic_launcher_background.xml");
    fs::write(
        &values_path,
        format!(
            r#"<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#{:02X}{:02X}{:02X}</color>
</resources>
"#,
            background[0], background[1], background[2]
        ),
    )
    .map_err(|e| e.to_string())?;
    push_meta_file(files, &values_path, "Android background color XML");
    Ok(())
}

fn write_zip(dir: &Path, files: &[IconFile]) -> Result<String, String> {
    let zip_path = dir.join("icon-pack.zip");
    let file = fs::File::create(&zip_path).map_err(|e| format!("创建 ZIP 失败: {e}"))?;
    let mut zip = zip::ZipWriter::new(file);
    let options = zip::write::SimpleFileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated);
    for item in files {
        let path = PathBuf::from(&item.path);
        let relative = path
            .strip_prefix(dir)
            .map_err(|e| format!("路径不在输出目录内: {e}"))?;
        zip.start_file(relative.to_string_lossy().replace('\\', "/"), options)
            .map_err(|e| format!("ZIP 写入失败: {e}"))?;
        let bytes = fs::read(&path).map_err(|e| format!("读取失败: {e}"))?;
        zip.write_all(&bytes)
            .map_err(|e| format!("ZIP 写入失败: {e}"))?;
    }
    zip.finish().map_err(|e| format!("ZIP 完成失败: {e}"))?;
    Ok(zip_path.to_string_lossy().into_owned())
}

pub fn generate_icon_pack(
    image_base64: &str,
    output_dir: &str,
    background: &str,
    platforms: &[String],
) -> Result<IconPackResult, String> {
    if output_dir.trim().is_empty() {
        return Err("请先选择输出目录".into());
    }
    let src = square(&decode(image_base64)?);
    if src.width() < 512 {
        // Still generate, but warn the caller.
    }
    let bg = parse_hex_color(background)?;
    let dir = Path::new(output_dir);
    fs::create_dir_all(dir).map_err(|e| format!("创建输出目录失败: {e}"))?;

    let mut files = Vec::new();
    let mut warnings = Vec::new();
    if src.width() < 1024 {
        warnings.push(format!(
            "源图边长 {}px 小于推荐的 1024px，放大的图标可能模糊",
            src.width()
        ));
    }

    for platform in platforms {
        match platform.as_str() {
            "ios" => write_ios(&src, dir, bg, &mut files)?,
            "android" => write_android(&src, dir, bg, &mut files)?,
            "play" => {
                let icon = render(&src, 512, 0, 0, Some(bg));
                push_file(
                    &mut files,
                    dir,
                    "play-store/icon-512.png",
                    "Google Play 512",
                    512,
                    &icon,
                    true,
                )?;
            }
            "stores" => {
                let icon = render(&src, 512, 0, 0, Some(bg));
                push_file(
                    &mut files,
                    dir,
                    "stores/icon-512.png",
                    "国内商店 512",
                    512,
                    &icon,
                    false,
                )?;
                let round = render(&src, 512, 0, 50, Some(bg));
                push_file(
                    &mut files,
                    dir,
                    "stores/icon-512-round.png",
                    "国内商店 512 圆角",
                    512,
                    &round,
                    false,
                )?;
            }
            other => warnings.push(format!("忽略未知平台: {other}")),
        }
    }
    if files.is_empty() {
        return Err("未选择任何平台".into());
    }
    let zip_path = write_zip(dir, &files)?;
    Ok(IconPackResult {
        output_dir: dir.to_string_lossy().into_owned(),
        zip_path,
        files,
        warnings,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_hex_colors() {
        assert_eq!(parse_hex_color("#112233").unwrap(), Rgba([17, 34, 51, 255]));
        assert_eq!(
            parse_hex_color("11223380").unwrap(),
            Rgba([17, 34, 51, 128])
        );
        assert!(parse_hex_color("red").is_err());
        assert!(parse_hex_color("#12345").is_err());
    }

    #[test]
    fn circle_mask_is_opaque_in_center_and_clear_at_corners() {
        let mask = rounded_mask(100, 100, 50);
        assert_eq!(mask[50 * 100 + 50], 255);
        assert_eq!(mask[0], 0);
        assert_eq!(mask[99], 0);
        let edge = mask[50 * 100]; // left edge at vertical center
        assert!(edge > 200);
    }

    #[test]
    #[ignore = "full icon pack generation is intentionally slow"]
    fn generates_complete_icon_pack() {
        let mut source = RgbaImage::new(1024, 1024);
        for (x, y, pixel) in source.enumerate_pixels_mut() {
            *pixel = Rgba([(x % 256) as u8, (y % 256) as u8, 120, 255]);
        }
        let (png, _) = encode(&DynamicImage::ImageRgba8(source), "png", 100).unwrap();
        let image_base64 = base64::engine::general_purpose::STANDARD.encode(png);
        let dir = std::env::temp_dir().join(format!(
            "release-assistant-icon-test-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        let result = generate_icon_pack(
            &image_base64,
            dir.to_str().unwrap(),
            "#112233",
            &[
                "ios".into(),
                "android".into(),
                "play".into(),
                "stores".into(),
            ],
        )
        .unwrap();
        assert!(result.files.len() >= 30);
        assert!(Path::new(&result.zip_path).exists());
        let contents =
            fs::read_to_string(dir.join("ios/AppIcon.appiconset/Contents.json")).unwrap();
        assert!(contents.contains("ios-marketing"));
        assert!(contents.contains("ipad"));
        assert!(!contents.contains("Icon-76@1x.png"));
        for entry in fs::read_dir(dir.join("ios/AppIcon.appiconset")).unwrap() {
            let path = entry.unwrap().path();
            if path.extension().and_then(|value| value.to_str()) == Some("png") {
                let icon = image::open(&path).unwrap();
                assert!(
                    !icon.color().has_alpha(),
                    "{} has an alpha channel",
                    path.display()
                );
            }
        }
        assert!(dir
            .join("android/res/mipmap-anydpi-v26/ic_launcher.xml")
            .exists());
        assert!(dir.join("play-store/icon-512.png").exists());
        assert!(dir.join("stores/icon-512-round.png").exists());

        let zip_file = fs::File::open(&result.zip_path).unwrap();
        let mut archive = zip::ZipArchive::new(zip_file).unwrap();
        let names: Vec<String> = (0..archive.len())
            .map(|i| archive.by_index(i).unwrap().name().to_string())
            .collect();
        assert!(names.contains(&"ios/AppIcon.appiconset/Contents.json".to_string()));
        assert!(names.contains(&"android/res/mipmap-anydpi-v26/ic_launcher.xml".to_string()));
        assert!(names.contains(&"android/res/values/ic_launcher_background.xml".to_string()));
        assert!(
            names.contains(&"android/res/mipmap-xxxhdpi/ic_launcher_foreground.png".to_string())
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn zero_radius_keeps_everything_opaque() {
        let mask = rounded_mask(20, 20, 0);
        assert!(mask.iter().all(|v| *v == 255));
    }
}
