// MapLibre 6 runs its tiles in a module worker. Vite copies the worker file and gives its URL.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

/** MapLibre, its stylesheet and its worker. Meridian calls it in the browser only. */
export async function loadMapLib() {
  const [maplibre] = await Promise.all([
    import('maplibre-gl'),
    import('maplibre-gl/dist/maplibre-gl.css'),
  ]);
  maplibre.setWorkerUrl(workerUrl);
  return maplibre;
}
