#!/usr/bin/env python3
"""Stream a JSON array into complete, verified, deterministic gzip Case shards."""
import argparse
import gzip
import hashlib
import json
import random
import shutil
import tempfile
from pathlib import Path

MIB = 1024 * 1024


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError('Duplicate JSON object key: ' + key)
        result[key] = value
    return result


def bad_constant(value):
    raise ValueError('Invalid JSON numeric constant: ' + value)


DECODER = json.JSONDecoder(object_pairs_hook=unique_object, parse_constant=bad_constant)


def stream_cases(path):
    """Read one complete array element at a time; reject trailing data/commas."""
    with Path(path).open(encoding='utf-8') as source:
        buf, pos, eof = '', 0, False

        def fill():
            nonlocal buf, pos, eof
            buf = buf[pos:]
            pos = 0
            chunk = source.read(65536)
            buf += chunk
            eof = not chunk

        def token():
            nonlocal pos
            while True:
                while pos < len(buf) and buf[pos] in ' \t\r\n':
                    pos += 1
                if pos < len(buf):
                    return buf[pos]
                if eof:
                    return None
                fill()

        if token() != '[':
            raise ValueError('Source must be a JSON array')
        pos += 1
        if token() != ']':
            while True:
                token()
                while True:
                    try:
                        item, end = DECODER.raw_decode(buf, pos)
                        pos = end
                        break
                    except json.JSONDecodeError as error:
                        if eof:
                            raise ValueError('Invalid or truncated source JSON: ' + str(error)) from error
                        fill()
                if not isinstance(item, dict):
                    raise ValueError('Each Case must be a JSON object')
                yield item
                delimiter = token()
                if delimiter == ']':
                    break
                if delimiter != ',':
                    raise ValueError('Expected comma or closing array bracket')
                pos += 1
                if token() == ']':
                    raise ValueError('Trailing comma in source array')
        pos += 1
        if token() is not None:
            raise ValueError('Unexpected content after source array')


def encoded(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode('utf-8')


def sha256(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as source:
        for chunk in iter(lambda: source.read(MIB), b''):
            digest.update(chunk)
    return digest.hexdigest()


def build(source, output):
    source, output = Path(source).resolve(), Path(output).resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    staging = Path(tempfile.mkdtemp(prefix='.dedup-data-', dir=output.parent))
    seen, index, shards, pending, pending_size = set(), [], [], {}, 2
    oversized = []

    def flush():
        nonlocal pending, pending_size
        if not pending:
            return
        raw = encoded(pending)
        compressed = gzip.compress(raw, compresslevel=9, mtime=0)
        if len(compressed) >= 100 * MIB:
            raise ValueError('A file would exceed the Git ordinary-file limit')
        if len(compressed) > 40 * MIB:
            raise ValueError('A shard would exceed 40 MiB compressed')
        name = f'shard-{len(shards):03d}.json.gz'
        (staging / name).write_bytes(compressed)
        shards.append({'file': name, 'record_count': len(pending), 'compressed_bytes': len(compressed),
                       'uncompressed_bytes': len(raw), 'sha256': hashlib.sha256(compressed).hexdigest()})
        for item_id, item in pending.items():
            index.append({'aidp_item_id': item_id, 'name': item.get('poi', {}).get('name', ''),
                          'corr_name': item.get('corr_poi', {}).get('name', ''),
                          'poi_id': item.get('id', ''), 'corr_id': item.get('corr_id', ''),
                          'target_label': item.get('target_label', ''), 'source': item.get('source', ''),
                          'error_type': item.get('error_type', ''), 'shard': name})
        pending, pending_size = {}, 2

    try:
        for item in stream_cases(source):
            item_id = item.get('aidp_item_id')
            if not isinstance(item_id, str) or not item_id.strip():
                raise ValueError('aidp_item_id must be a nonempty string')
            if item_id in seen:
                raise ValueError('Duplicate aidp_item_id: ' + item_id)
            seen.add(item_id)
            size = len(encoded({item_id: item}))
            if pending and pending_size + size > 4 * MIB:
                flush()
            if size > 4 * MIB:
                oversized.append({'aidp_item_id': item_id, 'uncompressed_bytes': size})
            pending[item_id] = item
            pending_size += size
            if size > 4 * MIB:
                flush()
        flush()
        if not index:
            raise ValueError('The source has no Cases')
        (staging / 'index.json').write_bytes(encoded(index))
        manifest = {'format_version': 1, 'dataset': 'POI pair deduplication · independent false positives',
                    'total_records': len(index), 'index': 'index.json',
                    'index_bytes': (staging / 'index.json').stat().st_size,
                    'index_sha256': sha256(staging / 'index.json'), 'shards': shards,
                    'total_compressed_bytes': sum(s['compressed_bytes'] for s in shards),
                    'total_uncompressed_bytes': sum(s['uncompressed_bytes'] for s in shards),
                    'source_bytes': source.stat().st_size, 'source_sha256': sha256(source),
                    'oversized_cases': oversized}
        (staging / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        verify(source, staging)
        if output.exists() and any(output.iterdir()):
            raise ValueError('Refusing to overwrite existing dataset files')
        output.mkdir(exist_ok=True)
        for file in staging.iterdir():
            file.rename(output / file.name)
        return manifest
    finally:
        shutil.rmtree(staging)


def verify(source, directory):
    directory = Path(directory)
    manifest = json.loads((directory / 'manifest.json').read_text())
    index_path = directory / manifest['index']
    assert sha256(index_path) == manifest['index_sha256'], 'Index checksum mismatch'
    assert index_path.stat().st_size == manifest['index_bytes'], 'Index size mismatch'
    index = json.loads(index_path.read_text())
    found, id_shard = {}, {}
    for shard in manifest['shards']:
        file = directory / shard['file']
        assert file.stat().st_size == shard['compressed_bytes'], 'Compressed size mismatch'
        assert sha256(file) == shard['sha256'], 'Shard checksum mismatch'
        raw = gzip.decompress(file.read_bytes())
        assert len(raw) == shard['uncompressed_bytes'], 'Uncompressed size mismatch'
        items = json.loads(raw, object_pairs_hook=unique_object, parse_constant=bad_constant)
        assert len(items) == shard['record_count'], 'Shard record count mismatch'
        for item_id, item in items.items():
            assert isinstance(item_id, str) and item['aidp_item_id'] == item_id, 'ID mismatch'
            assert item_id not in found, 'Duplicate shard ID'
            found[item_id], id_shard[item_id] = item, file.name
    assert len(index) == len(found) == manifest['total_records'], 'Total count mismatch'
    assert len({row['aidp_item_id'] for row in index}) == len(index), 'Duplicate index ID'
    for row in index:
        assert row['shard'] == id_shard[row['aidp_item_id']], 'Index points to wrong shard'
        assert 'images' not in row and 'poi' not in row, 'Index contains complete Case data'
    source_count = 0
    for original in stream_cases(source):
        source_count += 1
        assert found.get(original['aidp_item_id']) == original, 'Complete Case differs from source'
    assert source_count == len(found), 'Missing or extra Case'
    sample = random.Random(20261217).sample(list(found), min(12, len(found)))
    return {'verified_records': source_count, 'all_cases_equal_to_source': True,
            'sample_ids': sample, 'verified_shards': len(manifest['shards']),
            'total_compressed_bytes': manifest['total_compressed_bytes'],
            'total_uncompressed_bytes': manifest['total_uncompressed_bytes']}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--output', type=Path, default=Path('docs/data/false-positive-independent'))
    parser.add_argument('--verify-only', action='store_true')
    args = parser.parse_args()
    result = verify(args.source, args.output) if args.verify_only else build(args.source, args.output)
    print(json.dumps(result, ensure_ascii=False, indent=2))
