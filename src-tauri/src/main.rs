#![cfg_attr(
    all(not(debug_assertions), feature = "desktop"),
    windows_subsystem = "windows"
)]

mod commands;
#[cfg(feature = "desktop")]
mod desktop;
#[cfg(test)]
mod integration_tests;
mod repository;
mod workspaces;

fn main() {
    #[cfg(feature = "desktop")]
    desktop::run();
}
