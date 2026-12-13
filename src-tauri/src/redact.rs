use std::sync::RwLock;

const MIN_REDACTED_CHARS: usize = 4;
const MASK: &str = "***";

static REDACTIONS: RwLock<Vec<String>> = RwLock::new(Vec::new());

pub fn redaction_set(values: Vec<String>) -> Vec<String> {
    let mut kept: Vec<String> = values
        .into_iter()
        .filter(|value| value.chars().count() >= MIN_REDACTED_CHARS)
        .collect();
    kept.sort_by(|a, b| b.len().cmp(&a.len()).then_with(|| a.cmp(b)));
    kept.dedup();
    kept
}

pub fn mask(text: &str, values: &[String]) -> String {
    values.iter().fold(text.to_string(), |masked, value| {
        masked.replace(value.as_str(), MASK)
    })
}

pub fn redact(text: &str) -> String {
    let values = REDACTIONS
        .read()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    mask(text, &values)
}

#[tauri::command]
pub fn set_log_redactions(values: Vec<String>) {
    let set = redaction_set(values);
    let count = set.len();
    *REDACTIONS
        .write()
        .unwrap_or_else(|poisoned| poisoned.into_inner()) = set;
    log::info!("{}", crate::logging::format_redactions(count));
}

#[cfg(test)]
mod tests {
    use super::{mask, redaction_set};

    fn strings(values: &[&str]) -> Vec<String> {
        values.iter().map(|value| value.to_string()).collect()
    }

    // behavior (AC-014): values under 4 characters are dropped, duplicates collapse, longest first.
    #[test]
    fn should_keep_distinct_values_of_4_or_more_chars_longest_first() {
        assert_eq!(
            redaction_set(strings(&["abcd", "abc", "", "s3cr3t-long", "abcd", "zz"])),
            strings(&["s3cr3t-long", "abcd"])
        );
    }

    // behavior (AC-014): every occurrence of every value is masked as ***.
    #[test]
    fn should_mask_every_occurrence_of_each_value() {
        let values = redaction_set(strings(&["s3cr", "s3cr3t-long"]));
        assert_eq!(
            mask(
                "connect failed: password s3cr3t-long rejected (s3cr, s3cr)",
                &values
            ),
            "connect failed: password *** rejected (***, ***)"
        );
    }

    // behavior (AC-014): a text without a registered value is unchanged.
    #[test]
    fn should_leave_text_without_values_unchanged() {
        assert_eq!(
            mask("query failed: syntax", &strings(&[])),
            "query failed: syntax"
        );
    }
}
