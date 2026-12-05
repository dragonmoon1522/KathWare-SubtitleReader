"""Comprueba la adaptación y que la distribución no cambie los lectores."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("packager", ROOT / "scripts/package_extension.py")
packager = importlib.util.module_from_spec(spec)
spec.loader.exec_module(packager)


class Packaging(unittest.TestCase):
    def test_firefox_keeps_source_and_only_adapts_manifest(self):
        manifest = {"version_name": "3.0.0", "minimum_chrome_version": "114",
                    "background": {"service_worker": "background/background.js"}}
        firefox = packager.browser_manifest(manifest, "firefox")
        self.assertEqual(manifest["background"], {"service_worker": "background/background.js"})
        self.assertEqual(firefox["background"], {"scripts": ["background/background.js"]})
        self.assertNotIn("version_name", firefox)
        self.assertNotIn("minimum_chrome_version", firefox)
        self.assertEqual(firefox["browser_specific_settings"]["gecko"]["data_collection_permissions"], {"required": ["none"]})

    def test_package_is_reproducible_and_has_manifest_at_root(self):
        with tempfile.TemporaryDirectory() as tmp:
            first = packager.build("firefox", Path(tmp))
            second = packager.build("firefox", Path(tmp))
            self.assertEqual(first["sha256"], second["sha256"])
            with zipfile.ZipFile(first["path"]) as archive:
                manifest = json.loads(archive.read("manifest.json"))
                self.assertEqual(manifest["version"], json.loads((packager.SOURCE / "manifest.json").read_text())["version"])
                for name in archive.namelist():
                    if name in {"manifest.json", "LICENSE.md"}:
                        continue
                    self.assertEqual(archive.read(name), (packager.SOURCE / name).read_bytes(), name)

    def test_unsafe_output_and_resource_paths_are_rejected(self):
        with self.assertRaises(ValueError):
            packager.build("firefox", packager.SOURCE / "dist")
        with self.assertRaises(ValueError):
            packager.validate_manifest({"manifest_version": 3, "version": "3.0.0", "icons": {"16": "../LICENSE.md"}})


if __name__ == "__main__":
    unittest.main()
