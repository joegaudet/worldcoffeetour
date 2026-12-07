import GlobeRoute from './globe-route';

export default class TripRoute extends GlobeRoute {
  model({ id }: { id: string }) {
    const trip = this.tour.tour.trips.find((t) => t.id === id);
    return trip
      ? {
          title: trip.name,
          kicker: `Trip · ${trip.when}`,
          stops: trip.stops,
          whole: false,
        }
      : null;
  }
}
