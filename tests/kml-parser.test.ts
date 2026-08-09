import { describe, it, expect } from 'vitest';
import { parseKmlToGeojson } from '../src/kml-parser.js';

const SAMPLE_KML = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document>
  <name>Test Map</name>
  <Placemark>
    <name>Controlled Zone</name>
    <Style>
      <LineStyle><color>ff0000ff</color><width>3</width></LineStyle>
      <PolyStyle><color>7f0000ff</color></PolyStyle>
    </Style>
    <Polygon>
      <outerBoundaryIs><LinearRing>
        <coordinates>37.0,50.0,0 37.1,50.0,0 37.1,50.1,0 37.0,50.1,0 37.0,50.0,0</coordinates>
      </LinearRing></outerBoundaryIs>
    </Polygon>
  </Placemark>
  <Placemark>
    <name>Contested Zone</name>
    <Polygon>
      <outerBoundaryIs><LinearRing>
        <coordinates>37.2,50.2,0 37.3,50.2,0 37.3,50.3,0 37.2,50.3,0 37.2,50.2,0</coordinates>
      </LinearRing></outerBoundaryIs>
      <innerBoundaryIs><LinearRing>
        <coordinates>37.22,50.22,0 37.28,50.22,0 37.28,50.28,0 37.22,50.28,0 37.22,50.22,0</coordinates>
      </LinearRing></innerBoundaryIs>
    </Polygon>
  </Placemark>
  <Placemark>
    <name>Ignored Line</name>
    <LineString><coordinates>37.0,50.0,0 37.5,50.5,0</coordinates></LineString>
  </Placemark>
</Document>
</kml>`;

const MULTI_KML = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>
  <Placemark><name>Multi</name><MultiGeometry>
    <Polygon><outerBoundaryIs><LinearRing><coordinates>
      37.0,50.0,0 37.1,50.0,0 37.1,50.1,0 37.0,50.0,0
    </coordinates></LinearRing></outerBoundaryIs></Polygon>
    <Polygon><outerBoundaryIs><LinearRing><coordinates>
      38.0,51.0,0 38.1,51.0,0 38.1,51.1,0 38.0,51.0,0
    </coordinates></LinearRing></outerBoundaryIs></Polygon>
  </MultiGeometry></Placemark>
</Document></kml>`;

describe('parseKmlToGeojson', () => {
  it('parses KML with multiple placemarks', () => {
    const fc = parseKmlToGeojson(SAMPLE_KML);
    expect(fc.type).toBe('FeatureCollection');
    expect(fc.features.length).toBe(2); // polygons only, LineString ignored
  });
  it('extracts feature names', () => {
    const fc = parseKmlToGeojson(SAMPLE_KML);
    expect(fc.features[0].properties.name).toBe('Controlled Zone');
    expect(fc.features[1].properties.name).toBe('Contested Zone');
  });
  it('converts KML fill color to CSS', () => {
    const fc = parseKmlToGeojson(SAMPLE_KML);
    expect(fc.features[0].properties.fill_color).toBe('#ff0000');
    expect(fc.features[0].properties.fill_opacity).toBeCloseTo(0.5, 1);
  });
  it('converts stroke color and width', () => {
    const fc = parseKmlToGeojson(SAMPLE_KML);
    expect(fc.features[0].properties.stroke_color).toBe('#ff0000');
    expect(fc.features[0].properties.stroke_width).toBe(3);
  });
  it('parses polygon coordinates correctly', () => {
    const fc = parseKmlToGeojson(SAMPLE_KML);
    expect(fc.features[0].geometry.type).toBe('Polygon');
    expect(fc.features[0].geometry.coordinates[0][0]).toEqual([37.0, 50.0]);
  });
  it('parses inner boundaries (holes)', () => {
    const fc = parseKmlToGeojson(SAMPLE_KML);
    expect(fc.features[1].geometry.coordinates.length).toBe(2); // outer + hole
  });
  it('ignores non-polygon geometries', () => {
    const fc = parseKmlToGeojson(SAMPLE_KML);
    expect(fc.features.every(f => f.geometry.type === 'Polygon')).toBe(true);
  });
  it('handles MultiGeometry', () => {
    const fc = parseKmlToGeojson(MULTI_KML);
    expect(fc.features[0].geometry.type).toBe('MultiPolygon');
    expect(fc.features[0].geometry.coordinates.length).toBe(2);
  });
  it('handles empty KML', () => {
    const fc = parseKmlToGeojson('<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document/></kml>');
    expect(fc.features.length).toBe(0);
  });
  it('closes unclosed rings', () => {
    const kml = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>
      <Placemark><Polygon><outerBoundaryIs><LinearRing><coordinates>
        37.0,50.0,0 37.1,50.0,0 37.1,50.1,0
      </coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
    </Document></kml>`;
    const ring = parseKmlToGeojson(kml).features[0].geometry.coordinates[0];
    expect(ring[0]).toEqual(ring[ring.length - 1]);
  });
  it('handles unstyled placemarks', () => {
    const kml = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>
      <Placemark><name>X</name><Polygon><outerBoundaryIs><LinearRing><coordinates>
        37,50,0 38,50,0 38,51,0 37,50,0
      </coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
    </Document></kml>`;
    const fc = parseKmlToGeojson(kml);
    expect(fc.features[0].properties.name).toBe('X');
    expect(fc.features[0].properties.fill_color).toBeUndefined();
  });
  it('strips altitude from coordinates', () => {
    const kml = `<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>
      <Placemark><Polygon><outerBoundaryIs><LinearRing><coordinates>
        37,50,100 38,50,200 38,51,300 37,50,100
      </coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
    </Document></kml>`;
    const coords = parseKmlToGeojson(kml).features[0].geometry.coordinates[0];
    expect(coords[0]).toEqual([37, 50]);
    expect(coords[0].length).toBe(2);
  });
});
