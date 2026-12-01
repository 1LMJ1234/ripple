# Narrative scenes: sources and boundaries

Source data for the remaining narrative scenes.

## Scanned materials and environment light

Poly Haven assets, CC0: https://polyhaven.com/license

- https://polyhaven.com/a/bark_brown_02
- https://polyhaven.com/a/forest_floor
- https://polyhaven.com/a/rocky_terrain_02
- https://polyhaven.com/a/snow_02
- https://polyhaven.com/a/kloppenheim_06_puresky

## Fogged window exterior

### Ordered handwriting data

- AnimCJK, FM&SH (2016–2026): https://github.com/parsimonhi/animCJK
- Fixed upstream commit: `99dba566b92daf45ae20d05e6c91d3f68d8619f2`, `graphicsZhHans.txt`, SHA-256 `3bb2150fe12edc7d82e18df0044c3e942aca6b8f399f8fd17aa0eee5197cbd62`.
- Ripple extracts 8,360 characters' ordered medians, retaining their original coordinates and stroke order. Outlines are omitted. Built by `tools/prepare-handwriting-data.cjs` on 2026-11-02. Runtime is offline.
- Data remains under the Arphic Public License. Full upstream COPYING, license and modification notice are bundled in `handwriting/`. No Folia application code is included in Ripple; the version-specific source study is in `docs/folia-0.7.24-study.md`.
- Unsupported characters use estimated font skeletons. That fallback does not guarantee authentic stroke order; it is reported in the runtime handwriting diagnostics.

- Aleksandar Pasaric, An Empty Street at Night, Tokyo: https://www.pexels.com/photo/an-empty-street-at-night-4344753/
- Pexels license: https://www.pexels.com/license/
- Used as a cropped/defocused exterior surface behind original procedural glass condensation and media-timed handwriting. It is a still photograph, not a moving 3D street.
- Coast and village variants remain AI-generated temporary plates (`car-locations-original.png`); these are not photographs and have not passed realism acceptance.

## City lights

The previous procedural block layout has been replaced with a geographically referenced Midtown Manhattan excerpt. Runtime assets are local under `new-york/`:

- 4,691 source building objects, 419,120 triangles. Source: TUM Chair of Geoinformatics, NYC Model release `NYC-Model-20170501`, derived from NYC Open Data. This is a historical LoD2 dataset, not a survey of the city in 2026.
- Project and original data provenance: https://www.asg.ed.tum.de/en/gis/projects/3d-city-model-of-new-york-city/
- Source tile service: https://www.3dcitydb.net/3dcitydb/fileadmin/public/3dwebclientprojects/NYC-Model-20170501/Building_gltf/
- 196 official 2024 NYC OTI aerial tiles stitched to a 3584 × 3584 mosaic, used for the ground and georeferenced rooftop UVs. Service: https://tiles.arcgis.com/tiles/yG5s3afENB5iO9fj/arcgis/rest/services/NYC_Orthos_2024/MapServer
- Official imagery item: https://www.arcgis.com/home/item.html?id=423f15185bd04f8dad8d99fba736772f ; credit: NYC OTI. Its use terms link to https://www.nyc.gov/main/terms-of-use . Copyright remains with the respective providers; Ripple does not relicense their data.
- Data retrieved and transformed on 2026-11-02. Geometry is converted from KML/glTF 1.0 into local east/up/south metre coordinates around 40.749 N, 73.986 W. No random building positions are substituted on load failure.
- Building facades, occupancy and night lighting are original illustrative shaders, not measured facade photographs or recorded night lighting. Daytime 2024 imagery and the older model can disagree where buildings have changed. The base is flattened; a surveyed terrain mesh is not included.
- See bundled `new-york/NOTICE.txt` and `docs/new-york-geography.md` for the processing and validation boundary.

## Rain Platform and Neon Alley surfaces

Ripple uses the 1K JPEG diffuse, OpenGL normal and roughness maps from Poly Haven for the two rain scenes. The files are bundled under `nightwalk/` and loaded on scene entry. Their download hashes were checked against the Poly Haven asset API.

- [Asphalt 02](https://polyhaven.com/a/asphalt_02) by Rob Tuytel, used on the road and track bed.
- [Concrete Pavement](https://polyhaven.com/a/concrete_pavement) by Charlotte Baglioni, used on the platform and sidewalk.
- [Concrete Wall 009](https://polyhaven.com/a/concrete_wall_009) by Charlotte Baglioni, used on the station office and alley façades.
- [Blue Metal Plate](https://polyhaven.com/a/blue_metal_plate) by Rob Tuytel, used on the rain shelter and train. The train's texture coordinates move with the carriages.
- [Gravel Floor](https://polyhaven.com/a/gravel_floor) by Matterfield and Jenelle van Heerden, used on the shaped ballast bed under the rails.
- [Wood Planks Dirt](https://polyhaven.com/a/wood_planks_dirt) by Rob Tuytel, used on the sleepers and the station bench.

These textures are distributed under the [Poly Haven CC0 asset license](https://polyhaven.com/license). Ripple provides the models, wet reflections, material tint and lighting.

## Earlier generated assets

`fuji-lake-original.png` and `tree-seasons-original.png` were generated for an earlier prototype. The current geographic terrain renderer does not use these images. They are not evidence of a reconstructed model.
