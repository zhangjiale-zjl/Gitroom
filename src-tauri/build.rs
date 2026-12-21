fn main() {
    #[cfg(feature = "desktop")]
    {
        // The Windows resource compiler reads the ICO outside Rust's dependency graph.
        println!("cargo:rerun-if-changed=icons/icon.ico");
        tauri_build::build();
    }
}
