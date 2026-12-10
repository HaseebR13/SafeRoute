"""Verify a clean Release build and publish using synthetic private files."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import uuid


def verify():
    project_root = Path(__file__).resolve().parents[1]
    temp_root = Path(tempfile.gettempdir()).resolve()
    stage = temp_root / ("saferoute-publish-" + uuid.uuid4().hex)
    # Inherit the user's temp folder permissions so the .NET build process can read the fixtures.
    stage.mkdir()
    try:
        shutil.copy2(project_root / "Directory.Build.props", stage)
        (stage / "data").mkdir()
        shutil.copy2(project_root / "data" / "liberty-market.json", stage / "data")
        for module in ("backend", "routing-engine", "ml", "database", "network"):
            shutil.copytree(project_root / module, stage / module,
                            ignore=shutil.ignore_patterns("App_Data", "bin", "obj", "__pycache__"))
        api = stage / "backend"
        private = api / "App_Data"
        (private / "keys").mkdir(parents=True)
        for name in ("accounts.json", "saferoute.db", "keys/test-key.xml"):
            (private / name).write_text("synthetic packaging fixture", encoding="utf-8")

        published = stage / "published"
        subprocess.run(["dotnet", "publish", str(api), "-c", "Release", "--nologo",
                        "-p:UseAppHost=false", "-o", str(published)], check=True)
        built = api / "bin" / "Release" / "net10.0"
        for directory in (built, published):
            if (directory / "App_Data").exists():
                raise AssertionError(f"Runtime data appeared in {directory.name}")
            for required in ("SafeRoute.Api.dll", "services/001_schema.sql", "services/traffic_model.json",
                             "services/liberty-market.json"):
                if not (directory / required).is_file():
                    raise AssertionError(f"Missing {required} in {directory.name}")
        for asset in ("index.html", "console.js", "console.css", "style.css", "inter-latin.woff2"):
            if not (published / "wwwroot" / asset).is_file():
                raise AssertionError(f"Published website is missing {asset}")
    finally:
        if stage.resolve().parent == temp_root and stage.name.startswith("saferoute-publish-"):
            shutil.rmtree(stage)
    print("PASS: Release build and publish exclude private runtime files and retain application assets")


if __name__ == "__main__":
    verify()
