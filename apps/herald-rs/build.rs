use std::process::Command;

const SOURCES: [&str; 11] = [
    "tables.ts",
    "../herald/src/http-limits.ts",
    "../herald/src/node-health.ts",
    "../herald/src/native/quest-models.ts",
    "../../packages/types/src",
    "../../packages/core/src/client/views",
    "../../packages/core/src/utils",
    "../../packages/core/src/sync",
    "../../config/source",
    "../../contracts/l3/world-native/schema",
    "../../packages/core/src/data/canonical-realms.json",
];

fn main() {
    let manifest = std::env::var("CARGO_MANIFEST_DIR").expect("cargo sets the manifest directory");
    let out = std::env::var("OUT_DIR").expect("cargo sets the output directory");
    let export = Command::new("bun")
        .arg(format!("{manifest}/tables.ts"))
        .output()
        .expect("bun runs the table export");
    assert!(
        export.status.success(),
        "tables.ts failed: {}",
        String::from_utf8_lossy(&export.stderr)
    );
    std::fs::write(format!("{out}/tables.json"), export.stdout).expect("tables.json is written");
    for source in SOURCES {
        println!("cargo:rerun-if-changed={manifest}/{source}");
    }
}
