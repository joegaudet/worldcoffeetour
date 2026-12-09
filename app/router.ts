import EmberRouter from '@ember/routing/router';
import config from 'worldcoffeetour/config/environment';

export default class Router extends EmberRouter {
  location = config.locationType;
  rootURL = config.rootURL;
}

Router.map(function () {
  // The old site's stop URLs: /coffee/<slug>/.
  this.route('coffee', { path: '/coffee/:slug' });
  this.route('region', { path: '/region/:id' });
  this.route('city', { path: '/city/:id' });
  this.route('trip', { path: '/trip/:id' });
  this.route('about');
  this.route('studio', function () {
    this.route('post', { path: '/posts/:id' });
    this.route('cafes');
    this.route('capture', { path: '/capture/:id' });
    this.route('cafe', { path: '/cafes/:id' });
    this.route('comments');
    this.route('calendar');
    this.route('users');
    this.route('account');
  });
  this.route('not-found', { path: '/*path' });
});
