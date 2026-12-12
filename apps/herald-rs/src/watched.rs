use std::borrow::Cow;
use std::collections::{BTreeMap, HashSet};

use serde::Deserialize;
use serde_json::value::{RawValue, to_raw_value};

use crate::scope;

pub struct Watched(HashSet<String>);

#[derive(Deserialize)]
struct RowModel<'a> {
    model: &'a str,
}

fn read<'a, Part: Deserialize<'a>>(text: &'a str) -> Part {
    serde_json::from_str(text).expect("Herald reads the messages it wrote")
}

impl Watched {
    pub fn new(models: Vec<String>) -> Watched {
        Watched(models.into_iter().collect())
    }

    pub fn narrow<'a>(&self, text: &'a str) -> Option<Cow<'a, str>> {
        let mut message: BTreeMap<&str, &RawValue> = read(text);
        if let Some(model) = message.get("model") {
            return self.0.contains(read::<&str>(model.get())).then_some(Cow::Borrowed(text));
        }
        let rows = ["set", "del"].map(|part| message.get(part).map(|rows| (part, self.rows_of(rows))));
        let rows: Vec<(&str, Box<RawValue>)> = rows.into_iter().flatten().collect();
        if rows.is_empty() {
            return Some(Cow::Borrowed(text));
        }
        let changes_nothing = rows.iter().all(|(_, rows)| rows.get() == "[]");
        if changes_nothing && read::<&str>(message["type"].get()) == "diff" {
            return None;
        }
        message.extend(rows.iter().map(|(part, rows)| (*part, &**rows)));
        Some(Cow::Owned(serde_json::to_string(&message).expect("message")))
    }

    fn rows_of(&self, rows: &RawValue) -> Box<RawValue> {
        let mut rows: Vec<&RawValue> = read(rows.get());
        rows.retain(|row| self.0.contains(read::<RowModel>(row.get()).model));
        to_raw_value(&rows).expect("rows")
    }
}

pub fn unstreamed(models: &[String], has_actor: bool) -> Vec<&str> {
    models.iter().map(String::as_str).filter(|model| !scope::is_streamed(model, has_actor)).collect()
}

#[cfg(test)]
mod tests {
    use super::{Watched, unstreamed};

    #[test]
    fn a_watched_stream_keeps_only_the_rows_of_its_models() {
        let watched = Watched::new(vec!["Seal".into()]);
        let narrowed = |text: &str| watched.narrow(text).map(|text| serde_json::from_str::<serde_json::Value>(&text).unwrap().to_string());
        let mixed = r#"{"type":"diff","block":7,"set":[{"key":"a","model":"Seal","value":{"n":"0x1"}},{"key":"b","model":"DeepSite","value":{}}],"del":[{"key":"c","model":"DeepSite"}],"epoch":"e","seq":3}"#;
        assert_eq!(
            narrowed(mixed).unwrap(),
            r#"{"block":7,"del":[],"epoch":"e","seq":3,"set":[{"key":"a","model":"Seal","value":{"n":"0x1"}}],"type":"diff"}"#
        );
        assert_eq!(narrowed(r#"{"type":"diff","set":[{"key":"b","model":"DeepSite","value":{}}],"del":[],"seq":4}"#), None);
        assert_eq!(narrowed(r#"{"type":"snapshot","epoch":"e","model":"DeepSite","rows":[],"seq":0}"#), None);
        for whole in [
            r#"{"type":"snapshot","epoch":"e","model":"Seal","rows":[],"seq":0}"#,
            r#"{"type":"snapshot_end","epoch":"e","seq":0}"#,
            r#"{"type":"head","block":7,"epoch":"e","seq":5}"#,
        ] {
            assert_eq!(watched.narrow(whole).as_deref(), Some(whole));
        }
    }

    #[test]
    fn a_stream_names_only_models_it_can_carry() {
        let models = ["Seal", "StoryEvent", "GameOverrides", "GameplayRejected", "Nothing"].map(String::from);
        assert_eq!(unstreamed(&models, false), ["GameOverrides", "GameplayRejected", "Nothing"]);
        assert_eq!(unstreamed(&models, true), ["GameOverrides", "Nothing"]);
    }
}
