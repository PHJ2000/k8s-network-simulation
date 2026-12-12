"""Build a portable bundle only from known application files and tested JAR."""

import hashlib
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

base = Path(__file__).resolve().parent.parent
archive = base / "dist/Gilmok-1.0.0.zip"
jar = "backend/target/gilmok-1.0.0.jar"
files = [
    "LICENSE",
    "README.md",
    "docs/compare.png",
    "docs/model.md",
    "compose.yaml",
    "compose.monitoring.yaml",
    "backend/Dockerfile",
    "backend/.dockerignore",
    jar,
    "deployments/gilmok.yaml",
    "monitoring/prometheus.yml",
    "monitoring/dashboards/gilmok.json",
    "monitoring/provisioning/dashboards/gilmok.yaml",
    "monitoring/provisioning/datasources/gilmok.yaml",
]


def put(bundle, name, data):
    item = ZipInfo("Gilmok/" + name, date_time=(2026, 12, 12, 0, 0, 0))
    item.create_system = 3
    item.external_attr = 0o100644 << 16
    bundle.writestr(item, data, compress_type=ZIP_DEFLATED)


def main():
    archive.parent.mkdir(exist_ok=True)
    hashes = []
    with ZipFile(base / jar) as app:
        if (
            app.testzip()
            or "BOOT-INF/classes/dev/gilmok/Application.class" not in app.namelist()
        ):
            raise ValueError("Run mvn clean verify in backend first.")
    with ZipFile(archive, "w") as bundle:
        for name in files:
            path = base / name
            if path.resolve() != path:
                raise ValueError("Symlinks are not included.")
            data = path.read_bytes()
            hashes.append(hashlib.sha256(data).hexdigest() + "  " + name)
            put(bundle, name, data)
        put(bundle, "SHA256SUMS", ("\n".join(hashes) + "\n").encode())
    print(hashlib.sha256(archive.read_bytes()).hexdigest(), archive.name)


if __name__ == "__main__":
    main()
