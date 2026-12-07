import GlobeRoute from './globe-route';

export default class IndexRoute extends GlobeRoute {
  model() {
    const { timeline } = this.tour.tour;
    return {
      title: `Around the world in ${timeline.length} cups`,
      kicker: 'Since 2015',
      stops: timeline,
      whole: true,
    };
  }
}
