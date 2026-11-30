//! Rebuilds the crate when the generated browser adapter changes.
//!
//! `#[wasm_bindgen(module = "/js/livekit-browser.js")]` copies the adapter into the bundle, but
//! cargo does not track that file, so a change to the adapter alone left stale JavaScript in
//! incremental builds.

fn main() {
    println!("cargo:rerun-if-changed=js/livekit-browser.js");
}
