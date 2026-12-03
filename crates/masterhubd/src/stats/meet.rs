use masterhub_core::config::MeetControl;
use masterhub_core::render::LiveData;
use masterhub_proto::Rgb;
use std::{fs, path::PathBuf, time::Duration};

// Atomic snapshot from integrations/meet. A dead adapter must never leave a live face.
fn snapshot() -> Option<serde_json::Value> {
    let path = PathBuf::from(std::env::var_os("XDG_RUNTIME_DIR")?).join("masterhub-meet/state.json");
    let file = fs::File::open(path).ok()?;
    if file.metadata().ok()?.modified().ok()?.elapsed().ok()? > Duration::from_secs(12) {
        return None;
    }
    serde_json::from_reader(file).ok()
}

pub(super) fn tile(control: MeetControl) -> LiveData {
    let (key, on, off) = match control {
        MeetControl::Mic => ("mic", "Live", "Muted"),
        MeetControl::Camera => ("camera", "On", "Off"),
        MeetControl::Hand => ("hand", "Raised", "Down"),
        MeetControl::Captions => ("captions", "On", "Off"),
    };
    let data = snapshot();
    let (state, color) = match data.as_ref().and_then(|v| v[key].as_str()) {
        Some("on") => (on, Rgb::new(96, 232, 144)),
        Some("off") => (off, Rgb::new(248, 133, 109)),
        Some("mixed") => ("Mixed", Rgb::new(249, 209, 88)),
        Some("unknown") => ("Unknown", Rgb::new(172, 180, 190)),
        _ => ("Offline", Rgb::new(150, 150, 150)),
    };
    LiveData::Meet { control, state: state.into(), color }
}
