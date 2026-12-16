fn main() {
    // Bake TMDB_API_KEY into the desktop binary when present (CI / local release).
    println!("cargo:rerun-if-env-changed=TMDB_API_KEY");
    println!("cargo:rerun-if-env-changed=NEXT_PUBLIC_TMDB_API_KEY");
    println!("cargo:rerun-if-changed=../../webos/data/config.local.json");
    tauri_build::build();
}
