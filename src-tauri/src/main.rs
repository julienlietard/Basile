// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Capture companion started by Basile through the Windows elevation prompt (no window).
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.first().map(String::as_str) == Some(basile_lib::CAPTURE_HELPER_FLAG) {
        std::process::exit(basile_lib::run_capture_helper(&args[1..]));
    }
    basile_lib::run()
}
