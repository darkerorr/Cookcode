//! "Save as" for user-initiated exports (conversations). The file is written only
//! where the user chose in the native save dialog; the webview never names a path.

use crate::error::{AppError, AppResult};

pub const MAX_EXPORT_BYTES: usize = 50 * 1024 * 1024;

/// Extension and dialog filter label for an allowed export format.
pub fn format_info(format: &str) -> AppResult<(&'static str, &'static str)> {
    match format {
        "markdown" => Ok(("md", "Markdown")),
        "json" => Ok(("json", "JSON")),
        _ => Err(AppError::config("Format d’export non pris en charge.")),
    }
}

/// Suggested file name: a plain name (no directory part), with the right extension.
pub fn suggested_name(name: &str, ext: &str) -> String {
    let stem: String = name
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or_default()
        .trim_end_matches(&format!(".{ext}"))
        .chars()
        .filter(|c| c.is_alphanumeric() || matches!(c, '-' | '_' | ' '))
        .take(80)
        .collect();
    let stem = stem.trim();
    format!("{}.{ext}", if stem.is_empty() { "export" } else { stem })
}

pub fn check_size(content: &str) -> AppResult<()> {
    if content.len() > MAX_EXPORT_BYTES {
        return Err(AppError::config("Export trop volumineux (50 Mio au plus)."));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_are_plain_and_formats_restricted() {
        assert_eq!(suggested_name("../../etc/passwd", "md"), "passwd.md");
        assert_eq!(suggested_name("Revue-API.md", "md"), "Revue-API.md");
        assert_eq!(suggested_name("", "json"), "export.json");
        assert!(format_info("markdown").is_ok());
        assert!(format_info("exe").is_err());
        assert!(check_size("x").is_ok());
    }
}
