import GlobeRoute from './globe-route';

export default class RegionRoute extends GlobeRoute {
  model({ id }: { id: string }) {
    const region = this.tour.tour.regions.find((r) => r.id === id);
    if (!region) return null;
    const stops = this.tour.tour.timeline.filter((s) => s.regionId === id);
    return {
      title: region.name,
      kicker: `Region · ${region.cities.length} cities`,
      stops,
      whole: false,
    };
  }
}
