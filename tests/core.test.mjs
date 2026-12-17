import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseNested, collectImages, sourceGroups, keyImages, resolvePoiImages,
  coordinates, distanceMeters, googleLinks, googleSourceLinks, googleSourceEntries,
} from '../docs/core.js';

test('doubly encoded source arrays retain every image, metadata and empty source', () => {
  const first = {origin_img_url: 'https://lh3.googleusercontent.com/a?size=large&x=1', tos_img_url: 'https://tos.example/a', img_title: '第一张', img_tag: 'room'};
  const second = {origin_img_url: 'https://gz0.googleusercontent.com/b', tos_img_url: ''};
  const third = {origin_url: 'https://example.com/c.jpg', tos_url: 'https://tos.example/c'};
  const doublyEncoded = JSON.stringify(JSON.stringify([first, second]));
  const poi = {source_img_lists_map: {google_api: [doublyEncoded, JSON.stringify([third])], empty: []}};
  const before = structuredClone(poi);
  const groups = sourceGroups(poi);
  assert.deepEqual(parseNested(doublyEncoded), [first, second]);
  assert.deepEqual(groups.map(group => [group.source, group.images.length]), [['google_api', 3], ['empty', 0]]);
  assert.deepEqual(groups[0].images.map(image => image.url), [first.origin_img_url, second.origin_img_url, third.origin_url]);
  assert.deepEqual(groups[0].images[0].alternateUrls, [first.tos_img_url]);
  assert.equal(groups[0].images[0].title, '第一张');
  assert.equal(groups[0].images[0].tag, 'room');
  assert.deepEqual(poi, before);
  // Numeric-looking strings are identifiers, not JSON numbers.
  assert.equal(parseNested('7653541149805825799'), '7653541149805825799');
});

test('key and shared images map TOS aliases back to original image URLs', () => {
  const origin = 'https://lh3.googleusercontent.com/photo?keep=1&size=large';
  const tos = 'https://tos.example/photo';
  const onlyTos = 'https://tos.example/no-origin';
  const poi = {
    images: [tos, onlyTos],
    source_img_lists_map: {google_api: [JSON.stringify([
      {origin_img_url: origin, tos_img_url: tos, img_title: 'Mapped original'},
      {origin_url: '', tos_url: onlyTos},
    ])]},
  };
  assert.deepEqual(keyImages(poi).map(image => image.url), [origin, onlyTos]);
  assert.equal(keyImages(poi)[0].title, 'Mapped original');
  assert.deepEqual(resolvePoiImages(poi, [tos, origin]).map(image => image.url), [origin, origin]);
  assert.equal(collectImages({origin_url: origin, tos_url: tos, url: tos})[0].url, origin);
  assert.equal(collectImages({origin_img_url: origin, tos_img_url: tos})[0].url, origin);
  assert.equal(collectImages({tos_img_url: onlyTos})[0].url, onlyTos);
  assert.equal(collectImages({websites: [origin]}).length, 0);
  assert.deepEqual(sourceGroups({source_img_lists_map: {}, img_list: {other: [origin]}}), []);
});

test('Haversine uses R=6373 km and raw Places location coordinates', () => {
  const zero = {latitude: 0, longitude: 0};
  assert.equal(distanceMeters(zero, zero), 0);
  assert.ok(Math.abs(distanceMeters(zero, {location: {latitude: 0, longitude: 1}}) - 111229.83322959862) < 1e-7);
  assert.deepEqual(coordinates({location: {latitude: '12.5', longitude: '-45'}}), {lat: 12.5, lon: -45});
  assert.ok(Number.isFinite(distanceMeters(zero, {latitude: 0, longitude: 180})));
  for (const latitude of [undefined, null, '', false, NaN, Infinity, 'bad', '0x10', '0b1', 91, -91]) {
    assert.equal(coordinates({latitude, longitude: 0}), null);
    assert.equal(distanceMeters({latitude, longitude: 0}, zero), null);
  }
  for (const longitude of ['', false, null, Infinity, 'not-a-coordinate', 181, -181]) {
    assert.equal(coordinates({latitude: 0, longitude}), null);
  }
  assert.equal(coordinates({location: {latitude: 1}}), null);
  assert.equal(distanceMeters({}, zero), null);
});

test('Google links retain paired source IDs without borrowing another provider ID', () => {
  const poi = {
    name: 'Paired sources', address: 'An address',
    third_id_source_list: ['booking', ' GOOGLE_API ', 'agoda', 'google_api', 'google_api'],
    third_id_list: ['12345678', ' ChIJfirst ', '87654321', 'EjVSecond', 'ChIJfirst'],
    websites: ['https://www.google.com/?ftid=legacy-root'],
  };
  const before = structuredClone(poi);
  const entries = googleSourceEntries(poi);
  assert.deepEqual(entries.map(entry => [entry.index, entry.id]), [[1, 'ChIJfirst'], [3, 'EjVSecond'], [4, 'ChIJfirst']]);
  for (const entry of entries) {
    const url = new URL(entry.url);
    assert.equal(url.pathname, '/maps/search/');
    assert.equal(url.searchParams.get('api'), '1');
    assert.equal(url.searchParams.get('query_place_id'), entry.id);
  }
  assert.deepEqual(googleSourceLinks(poi).map(value => new URL(value).searchParams.get('query_place_id')), ['ChIJfirst', 'EjVSecond']);
  assert.deepEqual(poi, before);
});

test('raw Places results use their exact place ID and displayName instead of a Google homepage', () => {
  const place = {
    id: 'ChIJRawPlace', name: 'places/ChIJRawPlace',
    displayName: {text: 'Café & Hotel', languageCode: 'vi'},
    formattedAddress: '12 Nguyễn Văn A',
    location: {latitude: 10.5, longitude: 106.2},
    googleMapsUri: 'https://www.google.com/?ftid=0x1:0x2',
  };
  const before = structuredClone(place);
  const links = googleLinks(place, {allowGoogleId: true});
  assert.equal(links.length, 1);
  const url = new URL(links[0]);
  assert.equal(url.origin, 'https://www.google.com');
  assert.equal(url.pathname, '/maps/search/');
  assert.equal(url.searchParams.get('query_place_id'), place.id);
  assert.equal(url.searchParams.get('query'), 'Café & Hotel, 12 Nguyễn Văn A');
  assert.ok(!url.searchParams.has('ftid'));
  assert.deepEqual(place, before);
});

test('valid googleMapsUri links work without a source ID and unsafe URLs are ignored', () => {
  const maps = 'https://www.google.com/maps/place/Somewhere/?cid=123&hl=zh-CN';
  const short = 'https://maps.app.goo.gl/Example';
  assert.deepEqual(googleLinks({googleMapsUri: maps}), [maps]);
  assert.deepEqual(googleSourceLinks({googleMapsUri: short}), [short]);
  for (const value of ['javascript:alert(1)', 'https://www.google.com/?ftid=root', 'https://www.google.com/maps/', 'https://google.com.evil.example/maps/place/x', 'https://user:pass@google.com/maps/place/x']) {
    assert.deepEqual(googleSourceLinks({googleMapsUri: value}), []);
  }
});

test('source attribution is never inferred from an ordinary POI ID, name or coordinates', () => {
  const poi = {id: '42203861107220543', poi_id: '42203861107220543', name: 'An ordinary hotel', latitude: 0, longitude: 100, third_id_source_list: ['booking'], third_id_list: ['123']};
  assert.deepEqual(googleSourceEntries(poi), []);
  assert.deepEqual(googleSourceLinks(poi), []);
  assert.equal(googleLinks(poi).length, 1);
  assert.ok(!new URL(googleLinks(poi)[0]).searchParams.has('query_place_id'));
  assert.deepEqual(googleSourceLinks({third_id_list: ['', null, 123, 'ChIJunpaired'], third_id_source_list: ['google_api', 'google_api', 'google_api']}), []);
});
