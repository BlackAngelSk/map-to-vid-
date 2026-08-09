// ──────────────────────────────────────────────
// KML Parser — Converts KML to GeoJSON FeatureCollection.
// Supports Polygon, MultiPolygon, MultiGeometry, styles.
// ──────────────────────────────────────────────

export function parseKmlToGeojson(kmlString: string): any {
  const features: any[] = [];
  const placemarkRegex = /<Placemark[\s>]([\s\S]*?)<\/Placemark>/gi;
  let pmMatch: RegExpExecArray | null;
  while ((pmMatch = placemarkRegex.exec(kmlString)) !== null) {
    const pmBody = pmMatch[1];
    const nameMatch = pmBody.match(/<name>([^<]*)<\/name>/i);
    const name = nameMatch ? nameMatch[1].trim() : '';
    const style = extractKmlStyle(pmBody);
    const geometry = extractKmlGeometry(pmBody);
    if (geometry) {
      for (const geom of geometry) {
        features.push({ type: 'Feature', properties: { name, ...style }, geometry: geom });
      }
    }
  }
  return { type: 'FeatureCollection', features };
}

function kmlColorToCss(kc: string): { color: string; opacity: number } | null {
  if (!kc || kc.length < 8) return null;
  const a = parseInt(kc.substring(0, 2), 16), b = parseInt(kc.substring(2, 4), 16),
    g = parseInt(kc.substring(4, 6), 16), r = parseInt(kc.substring(6, 8), 16);
  if (isNaN(r) || isNaN(g) || isNaN(b) || isNaN(a)) return null;
  return { color: '#' + [r, g, b].map(c => c.toString(16).padStart(2, '0')).join(''), opacity: Math.round((a / 255) * 100) / 100 };
}

function extractKmlStyle(body: string): any {
  const result: any = {};
  const sm = body.match(/<Style[^>]*>([\s\S]*?)<\/Style>/i);
  if (!sm) return result;
  const sb = sm[1];
  const ps = sb.match(/<PolyStyle[^>]*>([\s\S]*?)<\/PolyStyle>/i);
  if (ps) {
    const c = ps[1].match(/<color>([^<]*)<\/color>/i);
    if (c) { const p = kmlColorToCss(c[1].trim()); if (p) { result.fill_color = p.color; result.fill_opacity = p.opacity; } }
  }
  const ls = sb.match(/<LineStyle[^>]*>([\s\S]*?)<\/LineStyle>/i);
  if (ls) {
    const c = ls[1].match(/<color>([^<]*)<\/color>/i);
    if (c) { const p = kmlColorToCss(c[1].trim()); if (p) result.stroke_color = p.color; }
    const w = ls[1].match(/<width>([^<]*)<\/width>/i);
    if (w) { const v = parseFloat(w[1]); if (!isNaN(v) && v > 0) result.stroke_width = v; }
  }
  return result;
}

function extractKmlGeometry(body: string): Array<{ type: string; coordinates: any }> | null {
  const geometries: Array<{ type: string; coordinates: any }> = [];
  const multiMatch = body.match(/<MultiGeometry[\s>]([\s\S]*?)<\/MultiGeometry>/i);
  if (multiMatch) {
    // MultiGeometry — extract only from inside it
    const innerRegex = /<Polygon[\s>]([\s\S]*?)<\/Polygon>/gi;
    let m: RegExpExecArray | null;
    while ((m = innerRegex.exec(multiMatch[1])) !== null) {
      const poly = extractPolygonCoordinates(m[1]);
      if (poly) geometries.push(poly);
    }
  } else {
    // Direct Polygons only (no MultiGeometry)
    const polygonRegex = /<Polygon[\s>]([\s\S]*?)<\/Polygon>/gi;
    let polyMatch: RegExpExecArray | null;
    while ((polyMatch = polygonRegex.exec(body)) !== null) {
      const poly = extractPolygonCoordinates(polyMatch[1]);
      if (poly) geometries.push(poly);
    }
  }
  if (geometries.length === 0) return null;
  if (geometries.length === 1) return geometries;
  return [{ type: 'MultiPolygon', coordinates: geometries.map(g => g.coordinates) }];
}

function extractPolygonCoordinates(body: string): { type: string; coordinates: any } | null {
  const rings: number[][][] = [];
  const outerMatch = body.match(/<outerBoundaryIs[\s>][\s\S]*?<LinearRing[\s>][\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>[\s\S]*?<\/LinearRing>[\s\S]*?<\/outerBoundaryIs>/i);
  if (outerMatch) { const ring = parseKmlCoordinates(outerMatch[1]); if (ring.length >= 4) rings.push(ring); }
  const innerRegex = /<innerBoundaryIs[\s>][\s\S]*?<LinearRing[\s>][\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>[\s\S]*?<\/LinearRing>[\s\S]*?<\/innerBoundaryIs>/gi;
  let innerMatch: RegExpExecArray | null;
  while ((innerMatch = innerRegex.exec(body)) !== null) { const ring = parseKmlCoordinates(innerMatch[1]); if (ring.length >= 4) rings.push(ring); }
  if (rings.length === 0) return null;
  return { type: 'Polygon', coordinates: rings };
}

function parseKmlCoordinates(raw: string): number[][] {
  const coords: number[][] = [];
  for (const pair of raw.trim().replace(/\s+/g, ' ').split(' ')) {
    const parts = pair.split(',');
    if (parts.length >= 2) {
      const lng = parseFloat(parts[0]), lat = parseFloat(parts[1]);
      if (!isNaN(lng) && !isNaN(lat)) coords.push([lng, lat]);
    }
  }
  if (coords.length >= 3) {
    const f = coords[0], l = coords[coords.length - 1];
    if (f[0] !== l[0] || f[1] !== l[1]) coords.push([f[0], f[1]]);
  }
  return coords;
}