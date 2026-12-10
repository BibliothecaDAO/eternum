use std::process::Command;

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
    for source in table_sources(&manifest, &out) {
        println!("cargo:rerun-if-changed={manifest}/{source}");
    }
}

fn table_sources(manifest: &str, out: &str) -> Vec<String> {
    let metafile = format!("{out}/tables-meta.json");
    let bundle = Command::new("bun")
        .args(["build", "tables.ts", "--target=bun"])
        .arg(format!("--metafile={metafile}"))
        .arg(format!("--outdir={out}/tables-bundle"))
        .current_dir(manifest)
        .output()
        .expect("bun lists the table export's sources");
    assert!(
        bundle.status.success(),
        "bun build tables.ts failed: {}",
        String::from_utf8_lossy(&bundle.stderr)
    );
    let meta: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(&metafile).expect("the metafile is written"))
            .expect("the metafile is JSON");
    meta["inputs"]
        .as_object()
        .expect("the metafile lists its inputs")
        .keys()
        .filter(|source| !source.contains("node_modules"))
        .cloned()
        .collect()
}
