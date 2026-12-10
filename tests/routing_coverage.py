"""Run the C# checks with the Microsoft coverage collector and enforce NFR-10."""
import argparse
import os
from pathlib import Path
import re
import shutil
import subprocess
import uuid
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
PROJECT = ROOT / "tests" / "SafeRoute.Checks"
SETTINGS = ROOT / "tests" / "routing-coverage.config"


def find_collector():
    name = "Microsoft.CodeCoverage.Console.exe"
    on_path = shutil.which(name)
    if on_path:
        return Path(on_path)
    vswhere = Path(os.environ.get("ProgramFiles(x86)", "C:/Program Files (x86)")) / "Microsoft Visual Studio/Installer/vswhere.exe"
    if vswhere.is_file():
        found = subprocess.check_output(
            [str(vswhere), "-all", "-products", "*", "-find",
             "Common7/IDE/Extensions/Microsoft/CodeCoverage.Console/" + name, "-utf8"],
            encoding="utf-8-sig",
        ).splitlines()
        if found:
            return Path(found[0])
    raise SystemExit("Provide --collector with the path to Microsoft.CodeCoverage.Console.exe.")


def measure(collector, output):
    subprocess.run(["dotnet", "build", str(PROJECT), "-c", "Debug", "--nologo"], cwd=ROOT, check=True)
    checks = PROJECT / "bin/Debug/net10.0/SafeRoute.Checks.dll"
    output.parent.mkdir(parents=True, exist_ok=True)
    scratch = output.with_name("routing-" + uuid.uuid4().hex + ".xml")
    try:
        result = subprocess.run(
            [str(collector), "collect", "-s", str(SETTINGS), "-f", "cobertura", "-o", str(scratch),
             "dotnet", str(checks)], cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
        )
        print(result.stdout, end="")
        result.check_returncode()
        if not re.search(r"^\d+ checks passed\.", result.stdout, re.MULTILINE):
            raise RuntimeError("Coverage collection ended without a successful test-suite summary.")
        tree = ET.parse(scratch)
        report = tree.getroot()
        if [p.get("name") for p in report.findall("./packages/package")] != ["SafeRoute.Core"]:
            raise RuntimeError("Expected exactly the SafeRoute.Core assembly in the report.")
        for entry in report.findall(".//class"):
            source = Path(entry.attrib["filename"])
            entry.set("filename", source.relative_to(ROOT).as_posix())
        total = int(report.attrib["lines-valid"])
        covered = int(report.attrib["lines-covered"])
        if total == 0:
            raise RuntimeError("No instrumented core lines found.")
        print(f"Core lines {covered}/{total} ({100 * covered / total:.2f}%). "
              f"Branches {report.attrib['branches-covered']}/{report.attrib['branches-valid']}.")
        tree.write(scratch, encoding="utf-8", xml_declaration=True)
        scratch.replace(output)
        print(f"Saved {output}")
        if 100 * covered < 70 * total:
            raise SystemExit("Below the NFR-10 routing-core line coverage target of 70%.")
    finally:
        scratch.unlink(missing_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--collector", type=Path, help="Microsoft Code Coverage Console executable")
    parser.add_argument("--output", type=Path, default=ROOT / ".work/routing-coverage.xml")
    args = parser.parse_args()
    measure(args.collector or find_collector(), args.output.resolve())
