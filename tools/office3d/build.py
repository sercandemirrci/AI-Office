"""3D ofisi üretir. Kullanım ve seçenekler README.md içindedir."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True

import bpy

import export
import scene as plan
import textures
from build_steps import ARGS, OUT, log, materials, option, preview
from kit import TILES


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    OUT.mkdir(parents=True, exist_ok=True)
    files = textures.build(OUT) if not all((OUT / f"{n}.webp").exists() for n in TILES) or "doku" in ARGS else {n: str(OUT / f"{n}.webp") for n in TILES}
    log("dokular hazır")
    evening = option("saat", "gunduz") == "aksam"
    mats = materials(files, evening)
    scene = plan.build()
    objects = {name: model.finish(mats) for name, model in scene.models.items()}
    triangles = {name: sum(len(p.vertices) - 2 for p in obj.data.polygons) for name, obj in objects.items()}
    total = sum(triangles[item[0]] for item in scene.items)
    log(f"{len(objects)} model, {len(scene.items)} yerleşim, {total:,} üçgen")
    if "sayim" in ARGS:
        use = {}
        for item in scene.items:
            use[item[0]] = use.get(item[0], 0) + triangles[item[0]]
        for name, count in sorted(use.items(), key=lambda i: -i[1])[:25]:
            print(f"  {name:36s} {count:8,d}  tek {triangles[name]:,}")
    if "onizleme" in ARGS:
        preview(scene, objects, mats, option("klasor", str(OUT)))
        return
    export.run(scene, objects, mats, option, log)


main()
