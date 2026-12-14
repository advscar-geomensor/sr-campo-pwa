const PROVIDERS = {
  esri: (z, x, y) =>
    `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
  opentopo: (z, x, y) =>
    `https://a.tile.opentopomap.org/${z}/${x}/${y}.png`,
  osm: (z, x, y) =>
    `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
};

function readEnv(key) {
  return globalThis.Netlify?.env?.get?.(key) ?? process.env?.[key] ?? "";
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function getRoute(pathname) {
  const clean = pathname
    .replace(/^\/\.netlify\/functions\/geo-bridge/, "")
    .replace(/^\/api\/geo/, "");
  return clean || "/";
}

function parseTileParams(url) {
  const provider = (url.searchParams.get("provider") || "esri").toLowerCase();
  const z = Number(url.searchParams.get("z"));
  const x = Number(url.searchParams.get("x"));
  const y = Number(url.searchParams.get("y"));
  if (!Object.hasOwn(PROVIDERS, provider)) {
    return { error: "Provedor inválido." };
  }
  const validInts = [z, x, y].every((n) => Number.isInteger(n) && n >= 0);
  const maxIndex = 2 ** z;
  if (!validInts || z > 19 || x >= maxIndex || y >= maxIndex) {
    return { error: "Coordenadas de tile inválidas." };
  }
  return { provider, z, x, y };
}

async function handleTile(url) {
  const parsed = parseTileParams(url);
  if (parsed.error) return jsonResponse({ ok: false, error: parsed.error }, 400);

  const { provider, z, x, y } = parsed;
  const customBase = readEnv(`GEO_TILE_${provider.toUpperCase()}_URL`);
  const upstreamUrl = customBase
    ? customBase.replace("{z}", z).replace("{x}", x).replace("{y}", y)
    : PROVIDERS[provider](z, x, y);

  try {
    const upstream = await fetch(upstreamUrl, {
      headers: { "User-Agent": "SR-CAMPO-PWA/1.0 (Geomensura)" },
    });
    if (!upstream.ok) {
      return jsonResponse({ ok: false, error: `Upstream HTTP ${upstream.status}` }, 502);
    }
    const contentType = upstream.headers.get("content-type") || "image/png";
    const buffer = await upstream.arrayBuffer();
    return new Response(buffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400",
        "X-Geo-Provider": provider,
      },
    });
  } catch {
    return jsonResponse({ ok: false, error: "Falha ao consultar provedor." }, 502);
  }
}

export default async (req) => {
  if (req.method !== "GET") {
    return jsonResponse({ ok: false, error: "Método não permitido." }, 405);
  }
  const url = new URL(req.url);
  const route = getRoute(url.pathname);

  if (route === "/health" || route === "/") {
    return jsonResponse({
      ok: true,
      service: "sr-campo-geo-bridge",
      providers: Object.keys(PROVIDERS),
    });
  }

  if (route === "/config") {
    return jsonResponse({
      ok: true,
      tileEndpoint: "/api/geo/tile",
      providers: Object.keys(PROVIDERS),
      maxTiles: 2000,
      defaultZooms: [15, 16, 17],
    });
  }

  if (route === "/tile") {
    return handleTile(url);
  }

  return jsonResponse({ ok: false, error: "Rota não encontrada." }, 404);
};
