use base64::Engine;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let mut args = std::env::args().skip(1);
    let source = args
        .next()
        .ok_or("usage: icon_pack <source.png> <output-dir>")?;
    let output = args
        .next()
        .ok_or("usage: icon_pack <source.png> <output-dir>")?;
    let bytes = std::fs::read(&source)?;
    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
    let platforms = ["ios", "android", "play", "stores"]
        .iter()
        .map(|value| value.to_string())
        .collect::<Vec<_>>();
    let result = tauri_desktop_template_lib::images::generate_icon_pack(
        &encoded, &output, "#1E50B4", &platforms,
    )?;
    println!("{}", serde_json::to_string_pretty(&result)?);
    Ok(())
}
