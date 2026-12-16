// Hide the extra console window on Windows release builds (installer / .exe).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    oxidesync_tauri_lib::run();
}
