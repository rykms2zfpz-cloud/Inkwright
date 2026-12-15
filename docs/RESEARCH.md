# Research for the Cast Builder and Universe Builder

As of 15 Dec 2026. Every external fact below was checked on that day; re-check versions, API names and licences on
build day (AGENTS.md rule 8). Where this file and the official docs disagree, the docs win.

## 1. Realistic characters: MetaHuman in Unreal Engine (chosen)

| Topic | Finding | Source |
| --- | --- | --- |
| Licence | Free for anyone under USD 1 million revenue; MetaHumans can be used with any engine or creative software. | [metahuman.com/license](https://www.metahuman.com/en-US/license) |
| Outside Unreal | Since UE 5.6, MetaHuman characters may be used in other engines and DCC tools, including commercially. | [CG Channel, June 2025](https://www.cgchannel.com/2025/06/you-can-now-sell-metahumans-or-use-them-in-unity-or-godot/) |
| AI use | The UE EULA once restricted using MetaHumans with AI; Epic removed those restrictions in Oct 2026 for users who accept the new EULA. Accept it before feeding renders to ComfyUI. | [Unreal Engine news, 29 Oct 2026](https://www.unrealengine.com/ue-devs-can-now-choose-to-train-ai-models-on-their-projects) |
| Creator is an editor tool | MetaHuman Creator runs inside Unreal Editor (asset editor of a MetaHuman Character asset). It is not a shippable runtime. | [MetaHuman Creator docs](https://dev.epicgames.com/documentation/metahuman/metahuman-creator) |
| Python API | UE 5.8+: `MetaHumanCharacterEditorSubsystem` with face coefficients and landmarks, body constraints (`get/set_body_constraints`, `target_measurement`), skin/eyes/makeup settings, wardrobe, cloud auto-rig and textures, `build_meta_human`, and export (`export_dcc`, `export_dna`, `export_geometry`, `export_materials`). | [Python scripting for MetaHuman Creator](https://dev.epicgames.com/documentation/metahuman/metahuman-creator-python-scripting-in-unreal-engine?lang=en-US) |
| Cloud steps | Auto-rigging and texture downloads need the editor signed in to an Epic account with MetaHuman cloud access. | same |
| Parametric body | Continuous body sliders (height, chest, waist, legs …) replaced the old 18 fixed bodies. | [Beginner's guide 5.6/5.7](https://medium.com/@Jamesroha/a-beginners-guide-to-metahumans-in-unreal-engine-5-6-and-5-7-e9b14fadbf3d) |
| Hardware | Recommended: 16 cores, 32 GB RAM, RTX 3070-class GPU with 8 GB VRAM. Assembly can exceed 32 GB RAM with large textures. Your PC (RTX 3080 Ti, 12 GB) is above the GPU bar; check RAM. | [MetaHuman hardware requirements](https://dev.epicgames.com/documentation/metahuman/metahuman-hardware-requirements-in-unreal-engine?lang=en-US) |
| Mac | The Creator plugin also runs on macOS since 5.7 (useful to try things on the MacBook; Animator is Windows-only). | same |
| Fantasy races | MetaHuman makes humans only. Elves etc. are made with custom sculpts (ears, heads) conformed through *Import From Custom Mesh*; creatures with fur and tails exist (e.g. a furred cat MetaHuman with a skeletal tail on UE 5.8). | [Stylized character tutorial](https://dev.epicgames.com/documentation/metahuman/metahuman-stylized-character-character-geometry-and-rig-creation), [Zuri the Metacat](https://forums.unrealengine.com/t/sameek-kundu-zuri-the-metacat/2846096) |

### Exports

| Need | How | Source |
| --- | --- | --- |
| `.glb` / `.gltf` | Built-in glTF Exporter plugin exports skeletal meshes, animation sequences, level sequences and materials, from the editor UI or Python (`GLTFExporter.export_to_gltf`, `GLTFExportOptions` with `export_vertex_skin_weights`, `export_morph_targets`, `export_animation_sequences`). Materials are baked to glTF PBR; complex Unreal materials lose detail. | [Exporting to glTF](https://dev.epicgames.com/documentation/en-us/unreal-engine/exporting-unreal-engine-content-to-gltf), [glTF content handling](https://dev.epicgames.com/documentation/en-us/unreal-engine/how-the-gltf-exporter-handles-unreal-engine-content) |
| `.fbx` | First `export_geometry` (head, body or combined skeletal mesh into the project), then a normal asset export task with an FBX exporter. Community reports some FBX quirks in Blender; test once. | [MetaHuman Export Tool](https://dev.epicgames.com/documentation/metahuman/metahuman-creator-export-tool-in-unreal-engine?lang=en-US) |
| DNA/DCC | `export_dcc` writes head and body DNA plus textures (zip of .dna/.png/.json) for Maya or Houdini. | same |
| Pictures, turntable | Movie Render Queue (or Movie Render Graph) from Python or the command line (`-LevelSequence`, `-MoviePipelineConfig`, or a custom Python executor). | [Command-line rendering with MRQ](https://dev.epicgames.com/documentation/unreal-engine/using-command-line-rendering-with-move-render-queue-in-unreal-engine) |

### Talking to Unreal from Inkwright

| Option | Notes | Source |
| --- | --- | --- |
| Remote Control API (chosen) | A web server inside Unreal answering HTTP (port 30010) and WebSocket (port 30020); it can call any function exposed to Blueprint and Python, including a Python `BlueprintFunctionLibrary` through its class default object path. | [Remote Control](https://dev.epicgames.com/documentation/unreal-engine/remote-control-for-unreal-engine), [WebSocket reference](https://dev.epicgames.com/documentation/unreal-engine/remote-control-api-websocket-reference-for-unreal-engine), [forum example](https://forums.unrealengine.com/t/executing-python-with-web-remote-control/156550) |
| Command line | `UnrealEditor-Cmd.exe project.uproject -ExecutePythonScript=script.py` (needs Python Editor Script plugin; the editor exits when the script ends). Good for batch exports and renders, not for live editing. | [Scripting the editor with Python](https://dev.epicgames.com/documentation/en-us/unreal-engine/scripting-the-unreal-editor-using-python) |

## 2. Rejected for the core path

| Option | Why not | Source |
| --- | --- | --- |
| Hunyuan3D 2.x / Omni (Tencent) | Licence territory excludes the EU, UK and South Korea; you are in Germany. | [Hunyuan3D-2 licence](https://huggingface.co/tencent/Hunyuan3D-2/blob/main/LICENSE) |
| TRELLIS.2 (Microsoft, MIT) | Needs ≥ 24 GB VRAM, tested on Linux only; output is a static mesh with no sliders or rig. | [TRELLIS.2 model card](https://huggingface.co/microsoft/TRELLIS.2-4B) |
| Pixel Streaming into Inkwright | Not needed now that Studio opens as its own window (author decision, 15 Dec 2026). | — |

## 3. Light fallback viewer (three.js + MakeHuman CC0)

| Topic | Finding | Source |
| --- | --- | --- |
| MakeHuman assets | Core assets (base mesh, targets, proxies) are CC0 since 2020; MPFB code is GPLv3 and MakeHuman code AGPL. Use assets, never their code. Old pages saying targets are AGPL predate the 2020 change. | [Licence page](https://static.makehumancommunity.org/about/license.html), [2020 change](https://static.makehumancommunity.org/oldsite/faq/what_changed_regarding_the_license_in_2020.html) |
| Asset packs | CC0 system assets, poses, skins, animal/furry transforms; some newer material packs are CC-BY (attribution). | [Asset packs](https://static.makehumancommunity.org/assets/assetpacks/index.html) |
| Formats | `.target` files hold vertex offsets from `base.obj`; MakeHuman 1.x bundles them into about 249 modifiers (`data/modifiers/modeling_modifiers.json`). | [Targets](https://static.makehumancommunity.org/assets/creatingassets/maketarget/targets.html), [makehuman.js notes](https://github.com/markandre13/makehuman.js) |
| Anny (NAVER) | Apache-2.0 body model built on MakeHuman knowledge; the free install may download non-commercial assets. Reference only. | [PyPI anny](https://pypi.org/project/anny/) |
| three.js | WebGPU renderer production-ready (`three/webgpu`) with automatic WebGL 2 fallback; r186 released Sept 2026. | [WebGPURenderer manual](https://threejs.org/manual/en/webgpurenderer) |
| Auto-rig for odd parts | UniRig (MIT) predicts skeletons and skin weights; needs 8 GB VRAM. | [UniRig](https://github.com/VAST-AI-Research/UniRig) |

## 4. Universe Builder

| Topic | Finding | Source |
| --- | --- | --- |
| Planet generation | Fibonacci points on a sphere → Delaunay/Voronoi cells → tectonic plates → elevation → moisture and temperature → biomes → rivers. | [Red Blob Games: planet generation](https://www.redblobgames.com/x/1843-planet-generation/), [Delaunay/Voronoi on a sphere](https://www.redblobgames.com/x/1842-delaunay-voronoi-sphere/) |
| Planet rendering | Cube-sphere quadtree LOD for orbit-to-ground zoom; floating origin and GPU LOD for precision. | [PlanetTechJS](https://www.npmjs.com/package/planettech), [Babylon real-scale planet](https://forum.babylonjs.com/t/wip-real-scale-planet/56910) |
| Political maps | Azgaar's Fantasy Map Generator (MIT) exports full JSON: cells, burgs, states, cultures, religions, routes, provinces. Its data model is documented only on a wiki and is "poorly defined"; write a tolerant importer with tests on real exports. | [Azgaar repo](https://github.com/Azgaar/Fantasy-Map-Generator), [Data model wiki](https://github.com/Azgaar/Fantasy-Map-Generator/wiki/Data-model) |

## 5. What this means for the plan

1. The realistic view is Unreal + MetaHuman in a separate **Inkwright Studio** window, driven over the Remote Control
   API. Everything in Inkwright stays data-first and works without Unreal installed.
2. Plan for UE 5.8+: the MetaHuman Python API page requires 5.8.
3. Fantasy race parts need real 3D work (sculpts, tails, wings). Expect humanoid races early, centaurs and lamias late.
4. Before publishing renders or models made with MetaHuman, accept the current UE EULA and re-check the licence FAQ.
