#![cfg_attr(
    all(not(debug_assertions), feature = "desktop"),
    windows_subsystem = "windows"
)]

#[cfg(any(feature = "engine", test))]
mod annotate;
mod commands;
#[cfg(feature = "desktop")]
mod desktop;
#[cfg(feature = "desktop")]
mod diff_window;
#[cfg(any(feature = "engine", test))]
mod image_preview;
#[cfg(test)]
mod integration_tests;
mod repository;
#[cfg(feature = "desktop")]
mod terminal;
mod tools;
#[cfg(all(feature = "vscode", not(feature = "desktop")))]
mod vscode;
#[cfg(feature = "engine")]
mod watch;
#[cfg(any(feature = "desktop", test))]
mod window_close;
#[cfg(test)]
mod workflow_tests;
mod workspaces;

fn main() {
    let mut arguments = std::env::args_os().skip(1);
    if arguments.next().as_deref() == Some(std::ffi::OsStr::new("--gitroom-sequence")) {
        let result = tools::sequence_editor(arguments.collect());
        std::process::exit(if result.is_ok() { 0 } else { 1 });
    }
    #[cfg(feature = "desktop")]
    desktop::run();
    #[cfg(all(feature = "vscode", not(feature = "desktop")))]
    vscode::run();
}
