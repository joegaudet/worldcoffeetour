import GlobeRoute from './globe-route';

export default class CityRoute extends GlobeRoute {
  model({ id }: { id: string }) {
    const city = this.tour.tour.cities.find((c) => c.id === id);
    if (!city) return null;
    const stops = this.tour.tour.timeline.filter((s) => s.cityId === id);
    return {
      title: city.city,
      kicker: `${city.continent} · ${city.country}`,
      stops,
      whole: false,
    };
  }
}
