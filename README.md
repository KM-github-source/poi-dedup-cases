# POI Pair Atlas

Independent viewer for 106 complete POI pair deduplication evaluation Cases.

**Website:** https://km-github-source.github.io/poi-dedup-cases/

GitHub Pages publishes the actual default branch's `/docs` directory. The viewer is buildless HTML/CSS/ES modules; no server, credentials, package installation, or third-party JavaScript CDN is required.

## Viewer

- Search either POI name, either POI ID, or the string Case ID; filter by the original `target_label` value.
- Compare `poi` and `corr_poi`, with each side's `googles` / `corr_googles` list. Maps links preserve Google source/ID pairing. Google truth selections are marked only when their zero-based index and ID agree.
- Show the original evaluation fields and reason, with audit history and complete downloadable Case JSON in collapsed disclosures.
- Render compact key images, source-grouped original images, shared images, lazy loading, 12-image pagination, and image zoom. Recursively decode nested JSON strings. Use origin URLs first and TOS only when origin is absent; actual failures show an original link. This dataset does not include a binary-cache upload.
- Compute distances in meters using the Haversine formula with R = 6373.0 km. Invalid coordinates have an explicit empty state.
- Share Cases using `#<aidp_item_id>`; all asset paths support the Pages project subdirectory.
- The supplied data's nested `corr_poi.poi_id` differs from top-level `corr_id` in all 106 Cases. The viewer labels the pairing ID and nested original ID separately; source records are never rewritten.

## Complete data

`docs/data/false-positive-independent/manifest.json` describes six standard UTF-8 JSON gzip shards, each mapping string `aidp_item_id` to the complete Case. The small `index.json` contains names, identifiers, original labels, and shard references, without images or complete Cases.

Every Case and field is preserved. The dataset contains 246 left-side and 274 right-side Google result entries. The manifest records the source SHA256, record counts, compressed and uncompressed sizes, and each gzip checksum. Browser code verifies the index and downloaded shard checksums before rendering.

Total gzip bytes: **5,284,768**. Total uncompressed shard bytes: **24,001,652**. Source bytes: **26,258,322**. The original large input file is not committed. The published Pages directory is approximately 5.2 MiB, below the 1 GB site limit.

## Reproduce and verify

Pass your local input path explicitly; local source paths are not stored in the repository:

```sh
python3 scripts/build_data.py /path/to/source.json
python3 scripts/build_data.py /path/to/source.json --verify-only
npm test
python3 -m http.server 8080 --directory docs
```

The builder streams the source array, rejects malformed JSON, duplicate object keys, non-string or duplicate Case IDs, and trailing content. It keeps complete Cases within a 4 MiB uncompressed shard budget (a larger single Case gets its own shard and is reported), enforces compressed-file limits, and verifies all generated Cases against the source before installing output files. It refuses to overwrite an existing nonempty dataset. Use an empty `--output` directory when rebuilding.

The source JSON and original image URLs are public through this repository and website. Images remain at their original providers; unavailable external images retain explicit load failure states and original links.
