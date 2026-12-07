import EmberRouter from '@ember/routing/router';
import config from 'worldcoffeetour/config/environment';

export default class Router extends EmberRouter {
  location = config.locationType;
  rootURL = config.rootURL;
}

Router.map(function () {
  // The old site's stop URLs: /coffee/<slug>/.
  this.route('coffee', { path: '/coffee/:slug' });
  this.route('not-found', { path: '/*path' });
});
